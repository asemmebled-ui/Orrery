import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import type { JobView } from '../shared/ipc'
import type { ToolManifest } from '../shared/manifest'

export const pastSchema = z.object({
  id: z.string(), toolId: z.string(), title: z.string(), status: z.enum(['done', 'failed', 'cancelled']), at: z.number(),
  inputs: z.array(z.string()), outputs: z.array(z.string()), options: z.record(z.string(), z.unknown()).nullable()
})
export type Past = z.infer<typeof pastSchema>
const MOST = 120
const LONGEST = 20_000

/** Anything that looks like a secret keeps the settings of that job out of the file, whichever tool it came from. */
export function holdsSecret(v: unknown, name = ''): boolean {
  if (typeof v === 'string') return v !== '' && /pass|secret|owner|token|^key$/i.test(name)
  if (Array.isArray(v)) return v.some((x) => holdsSecret(x, name))
  return typeof v === 'object' && v !== null && Object.entries(v).some(([k, x]) => holdsSecret(x, k))
}

/** Finished jobs, kept so they can be run again after a restart. */
export class History {
  private list: Past[] = []
  private seen = new Set<string>()
  constructor(private readonly file: string, private readonly tools: readonly ToolManifest[], private readonly on: () => boolean, private readonly onChange: (l: Past[]) => void) {
    try { this.list = z.array(pastSchema).parse(JSON.parse(readFileSync(file, 'utf8'))) } catch { /* None yet, or damaged. A list of old jobs is not worth stopping for. */ }
  }
  /** Newest first, without the ones still on show in the job list. */
  view = (current: readonly string[] = []): Past[] => this.list.filter((p) => !current.includes(p.id))
  find = (id: string): Past | undefined => this.list.find((p) => p.id === id)

  record(job: JobView, options: Record<string, unknown>): void {
    if (this.seen.has(job.id) || !job.finishedAt || job.status === 'queued' || job.status === 'running') return
    this.seen.add(job.id)
    if (!this.on() || this.tools.find((t) => t.id === job.toolId)?.history === false || 'update' in options) return
    const plain = !holdsSecret(options) && JSON.stringify(options).length <= LONGEST
    this.set([{ id: job.id, toolId: job.toolId, title: job.title, status: job.status, at: job.finishedAt, inputs: job.inputs, outputs: job.outputs.map((o) => o.path), options: plain ? options : null }, ...this.list])
  }
  clear(): void { this.set([]) }

  private set(list: Past[]): void {
    this.list = list.slice(0, MOST)
    try {
      if (!this.list.length) rmSync(this.file, { force: true })
      else { mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(`${this.file}.tmp`, JSON.stringify(this.list)); renameSync(`${this.file}.tmp`, this.file) }
    } catch { /* The job itself is done. Only the note about it is lost. */ }
    this.onChange(this.list)
  }
}
