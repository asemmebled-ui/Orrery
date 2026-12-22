import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { FileInfo, JobView } from '../shared/ipc'
import type { Lane, ToolManifest } from '../shared/manifest'
import { plural } from '../shared/format'
import { GONE } from './binaries'
import type { FromWorker, ToWorker } from '../shared/worker-protocol'

export interface WorkerHandle {
  post(message: ToWorker): void
  onMessage(listener: (m: FromWorker) => void): void
  onExit(listener: (code: number) => void): void
  /** Ends the process and anything it started. */
  kill(): void
}

export interface JobQueueDeps {
  spawnWorker(): WorkerHandle
  tools: readonly ToolManifest[]
  outputDirFor(toolId: string): string
  describe(path: string): Promise<FileInfo>
  binDir: string
  userBinDir: string
  resumeDir: string
  tempRoot: string
  onChange(jobs: JobView[]): void
  /** How long a cancelled worker may take before it is ended by force. */
  graceMs?: number
  /** True when the program's own files are missing. */
  damaged?: () => boolean
}

const LIMITS: Record<Lane, number> = { cpu: 2, net: 3, light: 4, ai: 1 }
const KEEP_FINISHED = 60
const IDLE_WORKERS = 2
const EMIT_MS = 80

interface Job {
  view: JobView
  lane: Lane
  options: Record<string, unknown>
  worker: WorkerHandle | null
  /** final path -> temporary path, for outputs that are not finished yet. */
  pending: Map<string, string>
  cancelling: boolean
  settled: boolean
}

export class JobQueue {
  private jobs: Job[] = []
  private idle: Worker[] = []
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly deps: JobQueueDeps) {}

  list = (): JobView[] => this.jobs.map((j) => ({ ...j.view }))
  get activeCount(): number {
    return this.jobs.filter((j) => j.view.status === 'queued' || j.view.status === 'running').length
  }

  start(toolId: string, files: string[], options: Record<string, unknown>, name?: string): string {
    const tool = this.deps.tools.find((t) => t.id === toolId)
    if (!tool) throw new Error(`Unknown tool: ${toolId}`)
    const first = files[0]?.split(/[\\/]/).pop()
    const title = name || files.length === 0 ? (name ?? tool.name) : files.length === 1 && first ? first : plural(files.length, 'file')
    const job: Job = {
      view: {
        id: randomUUID(), toolId, title, status: 'queued', progress: null, note: 'Waiting', inputs: files,
        outputs: [], data: null, warnings: [], error: null, createdAt: Date.now(), finishedAt: null
      },
      lane: tool.lane ?? 'cpu', options, worker: null, pending: new Map(), cancelling: false, settled: false
    }
    this.jobs.unshift(job)
    this.trim()
    this.pump()
    this.changed(true)
    return job.view.id
  }

  optionsOf = (id: string): Record<string, unknown> => this.jobs.find((j) => j.view.id === id)?.options ?? {}

  retry(id: string): string {
    const job = this.find(id)
    return this.start(job.view.toolId, job.view.inputs, job.options, job.view.title)
  }

  cancel(id: string): void {
    const job = this.find(id)
    if (job.view.status === 'queued') return void this.settle(job, 'cancelled')
    if (job.view.status !== 'running' || job.cancelling) return
    job.cancelling = true
    job.view.note = 'Stopping'
    job.worker?.post({ type: 'cancel' })
    const worker = job.worker
    setTimeout(() => {
      if (!job.settled) worker?.kill()
    }, this.deps.graceMs ?? 4000).unref()
    this.changed(true)
  }

  clearFinished(): void {
    this.jobs = this.jobs.filter((j) => !j.settled)
    this.changed(true)
  }

  /** Ends everything, for when the app quits. */
  async shutdown(): Promise<void> {
    const running = this.jobs.filter((j) => j.view.status === 'running')
    for (const j of this.jobs) if (j.view.status === 'queued') j.settled = true
    this.idle.forEach((w) => w.handle.kill())
    this.idle = []
    await Promise.all(running.map(async (j) => {
      j.settled = true
      j.worker?.kill()
      await this.removePartial(j)
    }))
  }

  private find(id: string): Job {
    const job = this.jobs.find((j) => j.view.id === id)
    if (!job) throw new Error('That job is no longer in the list.')
    return job
  }

  private pump(): void {
    for (const lane of Object.keys(LIMITS) as Lane[]) {
      let running = this.jobs.filter((j) => j.lane === lane && j.view.status === 'running').length
      // Jobs are listed newest first, so the oldest waiting one is at the end.
      for (const job of [...this.jobs].reverse()) {
        if (running >= LIMITS[lane]) break
        if (job.lane !== lane || job.view.status !== 'queued' || job.settled) continue
        running++
        job.view.status = 'running'
        job.view.note = 'Starting'
        void this.run(job)
      }
    }
  }

  private async run(job: Job): Promise<void> {
    let tempDir = ''
    try {
      tempDir = await mkdtemp(join(this.deps.tempRoot, 'job-'))
      if (job.cancelling || job.settled) return void (await this.settle(job, 'cancelled'))
      this.idle = this.idle.filter((w) => !w.dead)
      const worker = this.idle.pop() ?? new Worker(this.deps.spawnWorker())
      job.worker = worker.handle
      const end = await new Promise<Exclude<FromWorker, { type: 'progress' | 'reserved' | 'committed' | 'released' | 'warning' | 'title' | 'answer' }> | { type: 'exit'; code: number }>((resolve) => {
        worker.listen((m) => {
          switch (m.type) {
            case 'progress':
              if (job.cancelling) return
              job.view.progress = m.fraction
              if (m.note !== undefined) job.view.note = m.note
              return this.changed()
            case 'title':
              job.view.title = m.text
              return this.changed()
            case 'answer':
              return
            case 'reserved':
              return void job.pending.set(m.final, m.temp)
            case 'released':
              return void job.pending.delete(m.final)
            case 'committed':
              job.pending.delete(m.final)
              job.view.outputs = [...job.view.outputs, { path: m.final, name: m.final.split(/[\\/]/).pop()!, ext: '', size: 0, kind: 'other', url: '' }]
              return this.changed()
            case 'warning':
              job.view.warnings = [...job.view.warnings, { file: m.file, message: m.message }]
              return
            default:
              resolve(m)
          }
        }, (code) => resolve({ type: 'exit', code }))
        worker.handle.post({
          type: 'run', toolId: job.view.toolId, files: job.view.inputs, options: job.options,
          outputDir: this.deps.outputDirFor(job.view.toolId), binDir: this.deps.binDir, userBinDir: this.deps.userBinDir, resumeDir: this.deps.resumeDir, tempDir
        })
      })
      worker.listen(null, null)
      if (end.type !== 'exit') {
        if (this.idle.length < IDLE_WORKERS) this.idle.push(worker)
        else worker.handle.kill()
      }
      job.view.outputs = await Promise.all(job.view.outputs.map((o) => this.deps.describe(o.path).catch(() => o)))
      switch (end.type) {
        case 'done':
          job.view.data = end.data
          job.view.progress = 1
          return void (await this.settle(job, 'done'))
        case 'failed':
          job.view.error = { message: end.message, hint: end.hint, detail: end.detail }
          return void (await this.settle(job, 'failed'))
        case 'cancelled':
          return void (await this.settle(job, 'cancelled'))
        case 'exit':
          if (job.cancelling) return void (await this.settle(job, 'cancelled'))
          job.view.error = { message: 'The tool stopped unexpectedly.', hint: 'The file may be damaged or too large for the memory available. Try again, or try a smaller file.', detail: `Worker exited with code ${end.code}` }
          return void (await this.settle(job, 'failed'))
      }
    } catch (e) {
      job.view.error = { message: 'The job could not start.', hint: 'Restart Orrery and try again.', detail: String(e) }
      await this.settle(job, 'failed')
    } finally {
      if (tempDir) await rm(tempDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
    }
  }

  private async settle(job: Job, status: 'done' | 'failed' | 'cancelled'): Promise<void> {
    if (job.settled) return
    job.settled = true
    if (status === 'failed' && this.deps.damaged?.()) job.view.error = { ...GONE, detail: job.view.error?.detail ?? '' }
    job.worker = null
    await this.removePartial(job)
    job.view.status = status
    job.view.finishedAt = Date.now()
    if (status !== 'done') job.view.progress = null
    job.view.note = status === 'done' ? 'Finished' : status === 'failed' ? 'Failed' : job.view.outputs.length ? `Stopped. ${plural(job.view.outputs.length, 'finished file')} kept` : 'Stopped'
    this.pump()
    this.changed(true)
  }

  /** Removes temporary files, and claimed names that are still empty. Never touches a file with content. */
  private async removePartial(job: Job): Promise<void> {
    for (const [final, temp] of job.pending) {
      // Folders are only ever Orrery's own unfinished ones, which carry this name.
      await rm(temp, { force: true, recursive: /[\\/]\.orrery-[0-9a-f-]{36}$/.test(temp), maxRetries: 5, retryDelay: 100 }).catch(() => {})
      const size = await stat(final).then((s) => s.size, () => -1)
      if (size === 0) await rm(final, { force: true }).catch(() => {})
    }
    job.pending.clear()
  }

  private trim(): void {
    let finished = 0
    this.jobs = this.jobs.filter((j) => !j.settled || ++finished <= KEEP_FINISHED)
  }

  private changed(now = false): void {
    if (now) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      return this.deps.onChange(this.list())
    }
    this.timer ??= setTimeout(() => {
      this.timer = null
      this.deps.onChange(this.list())
    }, EMIT_MS)
  }
}

/** One process that can serve several jobs in turn. */
export class Worker {
  private message: ((m: FromWorker) => void) | null = null
  private exit: ((code: number) => void) | null = null
  dead = false
  constructor(readonly handle: WorkerHandle) {
    handle.onMessage((m) => this.message?.(m))
    handle.onExit((code) => {
      this.dead = true
      this.exit?.(code)
    })
  }
  listen(message: ((m: FromWorker) => void) | null, exit: ((code: number) => void) | null): void {
    this.message = message
    this.exit = exit
  }
}
