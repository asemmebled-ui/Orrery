import { create } from 'zustand'
import type { AppInfo, Channel, FileInfo, JobView, OrreryApi, RequestOf, Responses } from '../../shared/ipc'
import { takes } from '../../shared/manifest'
import type { AppState, Settings } from '../../shared/state'
import { stateSchema } from '../../shared/state'
import { isBuilt, toolById } from './registry'

declare global {
  interface Window { orrery: OrreryApi }
}

export type Route = { screen: 'home' } | { screen: 'tool'; id: string } | { screen: 'settings' }
export interface Notice { id: number; text: string; tone: 'info' | 'error' }

interface Ui {
  ready: boolean
  info: AppInfo | null
  app: AppState
  jobs: JobView[]
  route: Route
  palette: { open: boolean; query: string }
  help: boolean
  jobsOpen: boolean
  /** Files dropped on the home screen, waiting for a tool. */
  held: FileInfo[]
  /** Names or stand-ins for files being dragged over the window right now. */
  dragging: string[] | null
  /** What each tool screen is working on. Kept here so leaving a tool does not lose it. */
  toolFiles: Record<string, FileInfo[]>
  toolJob: Record<string, string>
  /** The file each tool is showing. */
  picked: Record<string, string>
  /** The web link each downloader is working on. */
  toolUrl: Record<string, string>
  notices: Notice[]
  /** The star under the pointer or focus, described in the status bar. */
  hinted: string | null
  go(route: Route): void
  openTool(id: string, files?: FileInfo[], url?: string): void
  addToolFiles(id: string, files: FileInfo[]): void
  removeToolFile(id: string, path: string): void
  moveToolFile(id: string, from: number, to: number): void
  pick(id: string, path: string): void
  setToolUrl(id: string, url: string): void
  setToolJob(id: string, jobId: string | null): void
  hold(files: FileInfo[]): void
  openPalette(query?: string): void
  notify(text: string, tone?: Notice['tone']): void
}

let noticeId = 0

export const useUi = create<Ui>((set, get) => ({
  ready: false,
  info: null,
  app: stateSchema.parse({}),
  jobs: [],
  route: { screen: 'home' },
  palette: { open: false, query: '' },
  help: false,
  jobsOpen: false,
  held: [],
  dragging: null,
  toolFiles: {},
  toolJob: {},
  picked: {},
  toolUrl: {},
  notices: [],
  hinted: null,
  go: (route) => set({ route, hinted: null }),
  openTool: (id, files = [], url) => {
    if (!isBuilt(id)) return
    set({ route: { screen: 'tool', id }, held: [], hinted: null, palette: { open: false, query: '' }, jobsOpen: false })
    if (files.length) {
      // New files start a new piece of work instead of joining the last one.
      if (!toolById(id)?.keepsFiles) set((s) => ({ toolFiles: { ...s.toolFiles, [id]: [] } }))
      get().setToolJob(id, null)
      get().addToolFiles(id, files)
    }
    if (url) get().setToolUrl(id, url)
    void call('usage:touch', id)
  },
  addToolFiles: (id, files) => {
    const tool = toolById(id)
    if (!tool) return
    const good = files.filter((f) => takes(tool, f))
    const bad = files.length - good.length
    if (bad) get().notify(`${tool.name} cannot use ${bad === 1 ? files.find((f) => !good.includes(f))!.name : `${bad} of those files`}. It takes ${describeAccepted(tool.accepts.extensions, tool.accepts.folders)}.`, 'error')
    if (!good.length) return
    set((s) => {
      const have = s.toolFiles[id] ?? []
      const fresh = good.filter((g) => !have.some((h) => h.path === g.path))
      return { toolFiles: { ...s.toolFiles, [id]: [...have, ...fresh] }, picked: { ...s.picked, [id]: good.at(-1)!.path } }
    })
    get().setToolJob(id, null)
  },
  removeToolFile: (id, path) => set((s) => ({ toolFiles: { ...s.toolFiles, [id]: (s.toolFiles[id] ?? []).filter((f) => f.path !== path) } })),
  moveToolFile: (id, from, to) => set((s) => {
    const list = [...(s.toolFiles[id] ?? [])]
    const [moved] = list.splice(from, 1)
    if (!moved || to < 0 || to > list.length) return s
    list.splice(to, 0, moved)
    return { toolFiles: { ...s.toolFiles, [id]: list } }
  }),
  pick: (id, path) => set((s) => ({ picked: { ...s.picked, [id]: path } })),
  setToolUrl: (id, url) => set((s) => ({ toolUrl: { ...s.toolUrl, [id]: url } })),
  setToolJob: (id, jobId) => set((s) => {
    const next = { ...s.toolJob }
    if (jobId) next[id] = jobId
    else delete next[id]
    return { toolJob: next }
  }),
  hold: (held) => set({ held }),
  openPalette: (query = '') => set({ palette: { open: true, query }, help: false }),
  notify: (text, tone = 'info') => {
    const id = ++noticeId
    set((s) => ({ notices: [...s.notices.slice(-2), { id, text, tone }] }))
    setTimeout(() => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })), tone === 'error' ? 8000 : 4000)
  }
}))

export function describeAccepted(extensions: string[], folders = false): string {
  if (!extensions.length) return folders ? 'folders' : 'no files'
  if (extensions.includes('*')) return folders ? 'any file or folder' : 'any file'
  const names = [...new Set(extensions.map((e) => ({ jpeg: 'JPG', tif: 'TIFF' })[e] ?? e.toUpperCase()))]
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]!
}

/** Calls main. A failure is shown to the person and returned as undefined, so callers cannot forget it. */
export async function call<C extends Channel>(channel: C, ...args: RequestOf<C> extends undefined ? [] : [RequestOf<C>]): Promise<Responses[C] | undefined> {
  try {
    return await window.orrery.call(channel, ...args)
  } catch (e) {
    useUi.getState().notify(e instanceof Error ? e.message : String(e), 'error')
    return undefined
  }
}

/** For calls with nothing to return: tells the caller whether it worked. */
export async function did<C extends Channel>(channel: C, ...args: RequestOf<C> extends undefined ? [] : [RequestOf<C>]): Promise<boolean> {
  try {
    await window.orrery.call(channel, ...args)
    return true
  } catch (e) {
    useUi.getState().notify(e instanceof Error ? e.message : String(e), 'error')
    return false
  }
}

export const patchSettings = (patch: Partial<Settings>): void => {
  // Show the change at once; main confirms it through the state event.
  useUi.setState((s) => ({ app: { ...s.app, settings: { ...s.app.settings, ...patch } } }))
  void call('settings:patch', patch).then((next) => {
    if (next) useUi.setState({ app: next })
    else void call('state:get').then((s) => s && useUi.setState({ app: s }))
  })
}

let lastHanded = 0
/** Explorer starts one copy for each selected file, so files that come close together belong together. */
function takeHanded(): void {
  void call('files:handed').then((files) => {
    if (!files?.length) return
    const { held, hold, go } = useUi.getState()
    const kept = Date.now() - lastHanded < 2500 ? held.filter((h) => !files.some((f) => f.path === h.path)) : []
    lastHanded = Date.now()
    go({ screen: 'home' })
    hold([...kept, ...files])
  })
}

export async function connect(): Promise<void> {
  window.orrery.on('state', (app) => useUi.setState({ app }))
  window.orrery.on('jobs', (jobs) => useUi.setState({ jobs }))
  window.orrery.on('stopRecording', () => window.dispatchEvent(new Event('orrery:stop-recording')))
  window.orrery.on('captured', (file) => useUi.getState().openTool('screenshot', [file]))
  window.orrery.on('open', (id) => useUi.getState().openTool(id))
  window.orrery.on('handed', takeHanded)
  takeHanded()
  window.orrery.on('problem', (text) => useUi.getState().notify(text, 'error'))
  window.orrery.on('summon', () => useUi.getState().openPalette())
  const [app, info, jobs] = await Promise.all([call('state:get'), call('app:info'), call('jobs:list')])
  useUi.setState({ ready: true, ...(app && { app }), info: info ?? null, jobs: jobs ?? [] })
}
