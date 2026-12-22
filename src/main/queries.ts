import type { FileInfo, QueryResult } from '../shared/ipc'
import type { FromWorker } from '../shared/worker-protocol'
import { GONE } from './binaries'
import { Worker, type WorkerHandle } from './jobs'

export interface QueryDeps {
  spawnWorker(): WorkerHandle
  describe(path: string): Promise<FileInfo>
  binDir: string
  userBinDir: string
  tempDir: string
  timeoutMs?: number
  /** True when the program's own files are missing, which explains any failure better than the failure does. */
  damaged?: () => boolean
}

interface Pending { toolId: string; name: string; input: unknown; key: string; worker: Worker | null; done: boolean; finish: (r: QueryResult) => void }

const PARALLEL = 3

/**
 * Short lookups for the interface, such as reading a video's length. They run in worker processes but
 * stay out of the job list. A new lookup with the same key replaces the one before it.
 */
export class Queries {
  private waiting: Pending[] = []
  private active: Pending[] = []
  private idle: Worker[] = []

  constructor(private readonly deps: QueryDeps) {}

  ask(toolId: string, name: string, input: unknown, key: string): Promise<QueryResult> {
    for (const old of [...this.waiting, ...this.active]) if (old.key === key) this.supersede(old)
    return new Promise((resolve) => {
      const q: Pending = { toolId, name, input, key, worker: null, done: false, finish: (r) => { if (!q.done) { q.done = true; resolve(r) } } }
      this.waiting.push(q)
      this.pump()
    })
  }

  /** Ends every lookup worker, so the files they hold open are free. New ones start when needed. */
  stopAll(): void {
    const all = [...this.idle, ...this.active.map((q) => q.worker)]
    this.idle = []
    for (const w of all) w?.handle.kill()
  }

  shutdown(): void {
    this.waiting = []
    for (const w of [...this.idle, ...this.active.map((q) => q.worker)]) w?.handle.kill()
  }

  private supersede(q: Pending): void {
    q.finish({ state: 'superseded' })
    this.waiting = this.waiting.filter((w) => w !== q)
    q.worker?.handle.post({ type: 'cancel' })
  }

  private pump(): void {
    while (this.active.length < PARALLEL && this.waiting.length) void this.run(this.waiting.shift()!)
  }

  private async run(q: Pending): Promise<void> {
    this.active.push(q)
    this.idle = this.idle.filter((w) => !w.dead)
    const worker = (q.worker = this.idle.pop() ?? new Worker(this.deps.spawnWorker()))
    let late = false
    const limit = setTimeout(() => { late = true; worker.handle.kill() }, this.deps.timeoutMs ?? 90_000)
    const end = await new Promise<FromWorker | null>((resolve) => {
      worker.listen((m) => { if (['answer', 'failed', 'cancelled'].includes(m.type)) resolve(m) }, () => resolve(null))
      worker.handle.post({ type: 'query', toolId: q.toolId, name: q.name, input: q.input, binDir: this.deps.binDir, userBinDir: this.deps.userBinDir, tempDir: this.deps.tempDir })
    })
    clearTimeout(limit)
    worker.listen(null, null)
    if (end) this.idle.push(worker)
    this.active = this.active.filter((a) => a !== q)
    this.pump()
    if (end?.type !== 'answer' && end?.type !== 'cancelled' && this.deps.damaged?.()) q.finish({ state: 'failed', ...GONE, detail: end?.type === 'failed' ? end.detail : '' })
    else if (end?.type === 'answer') {
      try {
        q.finish({ state: 'ok', data: end.data, files: await Promise.all(end.files.map((f) => this.deps.describe(f))) })
      } catch (e) {
        q.finish({ state: 'failed', message: 'The preview could not be read.', hint: 'Try again.', detail: String(e) })
      }
    } else if (end?.type === 'failed') q.finish({ state: 'failed', message: end.message, hint: end.hint, detail: end.detail })
    else if (end?.type === 'cancelled') q.finish({ state: 'superseded' })
    else if (late) q.finish({ state: 'failed', message: 'This took too long.', hint: 'The site or drive may be slow right now. Try again in a moment.', detail: '' })
    else q.finish({ state: 'failed', message: 'This stopped unexpectedly.', hint: 'Try again. If it keeps happening, quit Orrery from its icon near the clock and open it again.', detail: '' })
  }
}
