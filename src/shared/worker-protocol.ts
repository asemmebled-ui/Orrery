export interface RunMessage {
  type: 'run'
  toolId: string
  files: string[]
  options: Record<string, unknown>
  outputDir: string
  binDir: string
  tempDir: string
  userBinDir: string
  resumeDir: string
}
export interface QueryMessage {
  type: 'query'
  toolId: string
  name: string
  input: unknown
  binDir: string
  userBinDir: string
  tempDir: string
}
export type ToWorker = RunMessage | QueryMessage | { type: 'cancel' }

export type FromWorker =
  | { type: 'progress'; fraction: number | null; note?: string }
  /** Sent before anything is written, so main can clean up even if the worker dies. */
  | { type: 'reserved'; temp: string; final: string }
  | { type: 'committed'; final: string }
  | { type: 'released'; final: string }
  | { type: 'warning'; file: string; message: string }
  | { type: 'title'; text: string }
  | { type: 'answer'; data: unknown; files: string[] }
  | { type: 'done'; data: unknown }
  | { type: 'failed'; message: string; hint: string; detail: string }
  | { type: 'cancelled' }
