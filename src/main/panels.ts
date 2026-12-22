import { BrowserWindow, desktopCapturer, ipcMain, Notification, screen, type NativeImage } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import type { FileInfo } from '../shared/ipc'
import { act, focusAction, focusSettings, fresh, isRunning, NAMES, tick, type Focus, type FocusAction } from '../shared/focus'
import type { ThemeId } from '../shared/state'

interface Where { preload: string; page(name: string): string; win(): BrowserWindow | null; theme(): ThemeId }
const small = (w: Where): Electron.WebPreferences => ({ preload: w.preload, contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false })
const locked = (b: BrowserWindow): void => { b.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); b.webContents.on('will-navigate', (e) => e.preventDefault()) }
const rect = z.object({ x: z.number().min(0), y: z.number().min(0), w: z.number().min(2), h: z.number().min(2) })

/** Freezes every screen as a picture, lets the person draw a rectangle on it, and keeps only that part. */
export class Capture {
  private open: { window: BrowserWindow; image: NativeImage; width: number }[] = []
  private waiting = false
  constructor(private readonly where: Where, private readonly deps: { save(png: Buffer): Promise<FileInfo>; onDone(file: FileInfo): void; onError(message: string): void }) {
    ipcMain.handle('capture:picture', (e) => { const o = this.open.find((x) => x.window.webContents === e.sender); return o ? { url: `data:image/jpeg;base64,${o.image.toJPEG(90).toString('base64')}`, theme: where.theme() } : null })
    ipcMain.on('capture:ready', (e) => { const o = this.open.find((x) => x.window.webContents === e.sender); if (o) { o.window.show(); o.window.focus() } })
    ipcMain.on('capture:done', (e, input: unknown) => {
      const o = this.open.find((x) => x.window.webContents === e.sender)
      if (!o) return
      const area = input === null ? null : rect.safeParse(input).data
      this.close()
      if (!area) return
      const k = o.image.getSize().width / o.width
      const size = o.image.getSize()
      const [x, y] = [Math.min(size.width - 1, Math.round(area.x * k)), Math.min(size.height - 1, Math.round(area.y * k))]
      const part = o.image.crop({ x, y, width: Math.max(1, Math.min(size.width - x, Math.round(area.w * k))), height: Math.max(1, Math.min(size.height - y, Math.round(area.h * k))) })
      deps.save(part.toPNG()).then(deps.onDone, (x: unknown) => deps.onError(x instanceof Error ? x.message : String(x)))
    })
  }
  get active(): boolean { return this.open.length > 0 || this.waiting }

  async start(hide: boolean, wait: number): Promise<void> {
    if (this.active) return
    this.waiting = true
    try {
      const win = this.where.win()
      if (hide && win?.isVisible() && !win.isMinimized()) { win.minimize(); await new Promise((r) => setTimeout(r, 300)) }
      if (wait) await new Promise((r) => setTimeout(r, wait * 1000))
      const displays = screen.getAllDisplays()
      const [w, h] = [Math.max(...displays.map((d) => Math.round(d.size.width * d.scaleFactor))), Math.max(...displays.map((d) => Math.round(d.size.height * d.scaleFactor)))]
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } })
      for (const d of displays) {
        const s = sources.find((x) => x.display_id === String(d.id)) ?? (displays.length === 1 ? sources[0] : undefined)
        if (!s || s.thumbnail.isEmpty()) continue
        const window = new BrowserWindow({ ...d.bounds, show: false, frame: false, transparent: false, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, enableLargerThanScreen: true, backgroundColor: '#000000', title: 'Orrery capture', webPreferences: small(this.where) })
        locked(window)
        window.setAlwaysOnTop(true, 'screen-saver')
        window.setBounds(d.bounds)
        window.on('closed', () => { if (this.open.some((o) => o.window === window)) this.close() })
        this.open.push({ window, image: s.thumbnail, width: d.bounds.width })
        void window.loadURL(this.where.page('capture'))
      }
      if (!this.open.length) throw new Error('Windows did not hand over a picture of the screen. Try again.')
    } catch (e) { this.close(); this.deps.onError(e instanceof Error ? e.message : String(e)) } finally { this.waiting = false }
  }
  close(): void { const all = this.open; this.open = []; for (const { window } of all) if (!window.isDestroyed()) window.destroy() }
}

/** Keeps time in the main process, so no window has to be open or awake for it. */
export class FocusTimer {
  private state: Focus
  private mini: BrowserWindow | null = null
  private timer: NodeJS.Timeout | null = null
  constructor(private readonly where: Where, private readonly file: string, private readonly deps: { onState(s: Focus): void; showMain(): void }) {
    this.state = fresh()
    try { const saved = z.object({ settings: focusSettings, today: z.object({ day: z.string(), count: z.number(), minutes: z.number() }) }).parse(JSON.parse(readFileSync(file, 'utf8'))); this.state = { ...fresh(saved.settings), today: saved.today } } catch { /* The first time, or a damaged file. Neither is worth stopping for. */ }
    ipcMain.handle('mini:state', (e) => (e.sender === this.mini?.webContents ? { focus: this.state, theme: where.theme() } : null))
    ipcMain.on('mini:act', (e, input: unknown) => { const a = focusAction.safeParse(input); if (a.success && e.sender === this.mini?.webContents) this.act(a.data) })
  }
  get = (): Focus => this.state
  get miniOpen(): boolean { return this.mini !== null }

  act(a: FocusAction): void {
    if (a.do === 'mini') return a.open ? this.openMini() : this.mini?.close()
    if (a.do === 'main') return this.deps.showMain()
    this.set(act(tick(this.state, Date.now()).state, a, Date.now()))
  }
  private set(next: Focus): void {
    const keep = next.settings !== this.state.settings || next.today !== this.state.today
    this.state = next
    if (keep) try { writeFileSync(this.file, JSON.stringify({ settings: next.settings, today: next.today })) } catch { /* Losing a day's count is not worth an interruption. */ }
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    // Checked twice a second as well, because one long wait can be late after the PC has slept.
    if (next.mode === 'pomodoro' && next.ends !== null) this.timer = setTimeout(() => this.check(), Math.min(500, Math.max(20, next.ends - Date.now())))
    this.tell()
  }
  private check(): void {
    const { state, finished } = tick(this.state, Date.now())
    if (!finished) { if (this.state.ends !== null) this.timer = setTimeout(() => this.check(), Math.min(500, Math.max(20, this.state.ends - Date.now()))); return }
    this.set(state)
    if (Notification.isSupported()) {
      const n = new Notification({ title: finished === 'focus' ? 'Time for a break' : 'Back to it', body: `${NAMES[finished]} is over. ${NAMES[state.phase]}, ${state.settings[state.phase]} minutes${state.ends === null ? ', when you are ready' : ', has begun'}.`, silent: !state.settings.sound })
      n.on('click', () => this.deps.showMain())
      n.show()
    }
  }
  private tell(): void { this.deps.onState(this.state); this.mini?.webContents.send('mini:changed', { focus: this.state, theme: this.where.theme() }) }
  retheme(): void { this.tell() }

  private openMini(): void {
    if (this.mini) return void this.mini.showInactive()
    const area = screen.getDisplayMatching(this.where.win()?.getBounds() ?? screen.getPrimaryDisplay().bounds).workArea
    const [w, h] = [252, 92]
    const mini = (this.mini = new BrowserWindow({ width: w, height: h, x: area.x + area.width - w - 20, y: area.y + area.height - h - 20, show: false, frame: false, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Orrery timer', webPreferences: small(this.where) }))
    locked(mini)
    mini.setAlwaysOnTop(true, 'floating')
    mini.once('ready-to-show', () => mini.showInactive())
    mini.on('closed', () => { this.mini = null; this.tell() })
    void mini.loadURL(this.where.page('mini'))
    this.tell()
  }
  close(): void { if (this.timer) clearTimeout(this.timer); this.mini?.destroy() }
  running = (): boolean => isRunning(this.state)
}
