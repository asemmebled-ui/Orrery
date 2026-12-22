import type { z } from 'zod'

/** An expected failure, already worded for the person using the app. */
export class UserError extends Error {
  constructor(message: string, readonly hint = '', readonly detail = '') {
    super(message)
    this.name = 'UserError'
  }
}

export type BinaryName = 'ffmpeg' | 'ffprobe' | 'qpdf' | 'yt-dlp' | 'deno' | '7z' | 'realesrgan'

export interface OutputSpec {
  /** Input the name is based on, or use `name`. */
  from?: string
  name?: string
  /** Added before the extension, for example "-resized". */
  suffix?: string
  /** No dot. Defaults to the source's own extension. */
  ext?: string
  /** An empty file is a fine result. Usually it means something went wrong. */
  empty?: boolean
  /** A folder from `ctx.folder`, for files that belong together under fixed names. */
  folder?: string
}

export interface SpawnResult { code: number; stdout: string; stderr: string }

export interface SpawnOptions {
  cwd?: string
  onLine?: (line: string, stream: 'out' | 'err') => void
  /** Text for standard input. Use this for passwords, so they never appear in the process list. */
  input?: string
}

/** What both jobs and lookups can use. */
export interface BaseContext {
  signal: AbortSignal
  /** Scratch folder. For lookups it is shared and lasts until the app closes. */
  tempDir: string
  spawn(binary: BinaryName, args: string[], options?: SpawnOptions): Promise<SpawnResult>
  binaryPath(binary: BinaryName): string
  /** Where the app keeps newer copies of bundled programs. */
  userBinDir: string
}

export interface BackendContext<O> extends BaseContext {
  files: string[]
  options: O
  /** Survives failed and cancelled jobs, so downloads can resume. */
  resumeDir: string
  /** Replaces the job's name in the job list. */
  title(text: string): void
  progress(fraction: number | null, note?: string): void
  /** Reports something that could not be done, while the rest carries on. */
  warn(about: string, message: string): void
  /** Hands `write` a temporary path, then moves the result to a name that did not exist before. */
  output(spec: OutputSpec, write: (tempPath: string) => Promise<void>): Promise<string>
  /** Claims a new folder inside the output folder. If the job stops before anything is in it, it goes again. */
  folder(name: string): Promise<string>
  /** Like `output`, for a whole folder. `write` fills an empty one, which gets its name only when everything worked. */
  tree(name: string, write: (tempDir: string) => Promise<void>): Promise<string>
  /** Runs over every file. One bad file is reported and the rest continue. Throws if all of them fail. */
  eachFile(run: (file: string, index: number) => Promise<void>, parallel?: number): Promise<void>
}

export interface QueryAnswer {
  data?: unknown
  /** Files in the scratch folder the interface may show. */
  files?: string[]
}

export interface Backend<S extends z.ZodType = z.ZodType> {
  options: S
  /** Anything returned is shown to the interface as `job.data`. */
  run(ctx: BackendContext<z.output<S>>): Promise<unknown>
  /** Short lookups the interface makes while someone is choosing settings. Each checks its own input. */
  queries?: Record<string, (ctx: BaseContext, input: unknown) => Promise<QueryAnswer>>
}

export const defineBackend = <S extends z.ZodType>(b: Backend<S>): Backend<S> => b
export type { z }
