import { z } from 'zod'
import type { ModelState } from './models'
import { focusAction, type Focus } from './focus'
import { beginInput, type Begun, type Leftover, type Source } from './record'
import { presetSchema, schemas, settingsPatchSchema, type AppState } from './state'

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'folder' | 'other'
export interface FileInfo {
  path: string
  name: string
  ext: string
  size: number
  kind: FileKind
  /** Local address the interface may load this file from. */
  url: string
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
export interface JobError { message: string; hint: string; detail: string }
export interface JobView {
  id: string
  toolId: string
  title: string
  status: JobStatus
  /** 0 to 1, or null while the amount of work is not known. */
  progress: number | null
  note: string
  inputs: string[]
  outputs: FileInfo[]
  /** Results that are not files, such as checksums. */
  data: unknown
  /** Files in a batch that could not be processed. */
  warnings: { file: string; message: string }[]
  error: JobError | null
  createdAt: number
  finishedAt: number | null
}

export type QueryResult = { state: 'ok'; data: unknown; files: FileInfo[] } | { state: 'failed'; message: string; hint: string; detail: string } | { state: 'superseded' }

export type { ModelState }
export interface BinaryInfo { name: string; version: string | null; note: string }
export interface AppInfo {
  version: string
  defaultOutputDir: string
  packaged: boolean
  /** False when Windows or another program already owns the hotkey. */
  hotkeyActive: boolean
  captureActive: boolean
}

const paths = z.array(schemas.absolutePath).max(5000)
const none = z.undefined()

/** Every call the interface can make, with the shape main insists on. */
export const requests = {
  'app:info': none,
  'app:binaries': none,
  'models:list': none,
  'models:remove': z.enum(['cutout', 'upscale']),
  'state:get': none,
  'settings:patch': settingsPatchSchema,
  'settings:export': none,
  'settings:import': none,
  'usage:touch': schemas.toolId,
  'favourite:toggle': schemas.toolId,
  'preset:save': z.object({ toolId: schemas.toolId, name: presetSchema.shape.name, options: presetSchema.shape.options }),
  'preset:delete': z.object({ toolId: schemas.toolId, id: z.string().max(64) }),
  'files:pick': z.object({ extensions: z.array(z.string().regex(/^(?:\*|[a-z0-9]{1,8})$/)).max(60), multiple: z.boolean() }),
  'files:pickFolder': none,
  'files:describe': paths,
  'files:handed': none,
  'explorer:state': none,
  'licences:open': none,
  'explorer:set': z.boolean(),
  'files:saveClipboardImage': z.instanceof(Uint8Array).refine((b) => b.byteLength <= 200_000_000, 'Image is too large'),
  'files:open': schemas.absolutePath,
  'files:reveal': schemas.absolutePath,
  'files:copy': paths,
  /** Opens Explorer with this file or folder selected. Nothing is run. */
  'files:show': schemas.absolutePath,
  /** After a confirmation that names them, moves files to the Recycle Bin. Answers with the ones that went. */
  'files:trash': z.object({ paths: paths.min(1), why: z.string().max(400) }),
  /** Turns a finished page into a PDF. */
  'page:pdf': z.object({ html: z.string().max(60_000_000) }),
  'tool:query': z.object({ toolId: schemas.toolId, name: z.string().regex(/^[a-zA-Z]{1,40}$/), input: z.unknown(), key: z.string().max(80) }),
  'link:open': z.url({ protocol: /^https?$/ }).max(4000),
  'notes:list': none,
  'notes:save': z.object({ id: z.uuid(), text: z.string().max(5_000_000) }),
  /** Moves a note to the Recycle Bin after asking. False when the person changed their mind. */
  'notes:remove': z.uuid(),
  /** Opens the frozen screen to draw a rectangle on. The result arrives as an event. */
  'capture:start': z.object({ wait: z.number().int().min(0).max(10) }),
  'clips:view': none,
  'clips:pause': z.boolean(),
  'clips:pin': z.object({ id: z.string().max(64), on: z.boolean() }),
  'clips:remove': z.string().max(64),
  'clips:clear': none,
  'clips:copy': z.string().max(64),
  'focus:view': none,
  'focus:act': focusAction,
  'record:sources': z.enum(['screen', 'window']),
  'record:begin': beginInput,
  'record:hide': none,
  'record:chunk': z.object({ id: z.uuid(), bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength <= 200_000_000, 'Too much at once') }),
  'record:end': z.uuid(),
  'record:discard': z.string().max(2000),
  'record:leftovers': none,
  'jobs:list': none,
  'jobs:start': z.object({ toolId: schemas.toolId, files: paths, options: z.record(z.string().max(64), z.unknown()), title: z.string().max(300).optional() }),
  'jobs:cancel': z.string().max(64),
  'jobs:retry': z.string().max(64),
  'jobs:clear': none,
  'history:list': none,
  'history:again': z.string().max(64),
  'history:clear': none
} as const

export type Channel = keyof typeof requests
export type RequestOf<C extends Channel> = z.input<(typeof requests)[C]>

export interface Responses {
  'app:info': AppInfo
  'app:binaries': BinaryInfo[]
  'models:list': ModelState[]
  /** False when the person changed their mind. */
  'models:remove': boolean
  'state:get': AppState
  'settings:patch': AppState
  'settings:export': string | null
  'settings:import': boolean
  'usage:touch': void
  'favourite:toggle': void
  'preset:save': void
  'preset:delete': void
  'files:pick': FileInfo[]
  'files:pickFolder': string | null
  'files:describe': FileInfo[]
  'files:handed': FileInfo[]
  'explorer:state': 'on' | 'off' | 'other'
  'licences:open': void
  'explorer:set': 'on' | 'off' | 'other'
  'files:saveClipboardImage': FileInfo
  'files:open': void
  'files:reveal': void
  'files:copy': void
  'files:show': void
  'files:trash': string[]
  'page:pdf': FileInfo
  'tool:query': QueryResult
  'link:open': void
  'notes:list': { id: string; text: string; at: number }[]
  'notes:save': void
  'notes:remove': boolean
  'capture:start': void
  'clips:view': ClipView
  'clips:pause': void
  'clips:pin': void
  'clips:remove': void
  'clips:clear': void
  'clips:copy': void
  'focus:view': FocusView
  'focus:act': void
  'record:sources': Source[]
  'record:begin': Begun
  'record:hide': void
  'record:chunk': void
  'record:end': FileInfo
  'record:discard': void
  'record:leftovers': Leftover[]
  'jobs:list': JobView[]
  'jobs:start': string
  'jobs:cancel': void
  'jobs:retry': string
  'jobs:clear': void
  'history:list': PastJob[]
  /** The new job's id. */
  'history:again': string
  'history:clear': void
}

export interface PastJob { id: string; toolId: string; title: string; status: 'done' | 'failed' | 'cancelled'; at: number; inputs: string[]; outputs: string[]; /** Null when its settings were not kept. */ options: Record<string, unknown> | null }
export interface ClipView { on: boolean; paused: boolean; list: { id: string; text: string; at: number; pinned: boolean }[]; skipped: number }
export interface FocusView { focus: Focus; mini: boolean }

export interface Events {
  state: AppState
  jobs: JobView[]
  /** The global hotkey or tray asked for the command palette. */
  summon: null
  /** The keys that stop a recording were pressed, in any program. */
  stopRecording: null
  captured: FileInfo
  history: PastJob[]
  /** Explorer passed files over. Ask for them with `files:handed`. */
  handed: null
  /** Bring a tool forward. */
  open: string
  problem: string
  clips: ClipView
  focus: FocusView
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface OrreryApi {
  call<C extends Channel>(channel: C, ...args: RequestOf<C> extends undefined ? [] : [RequestOf<C>]): Promise<Responses[C]>
  on<E extends keyof Events>(event: E, listener: (payload: Events[E]) => void): () => void
  pathForFile(file: File): string
}
