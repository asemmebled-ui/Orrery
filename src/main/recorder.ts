import { desktopCapturer, globalShortcut, powerSaveBlocker, screen, session, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { createWriteStream, readdirSync, rmSync, statSync, type WriteStream } from 'node:fs'
import { join } from 'node:path'
import type { z } from 'zod'
import type { FileInfo } from '../shared/ipc'
import type { beginInput, Begun, Leftover, Source } from '../shared/record'

const STOP_KEYS = 'Control+Shift+F9'
const NAME = /^recording-(\d+)-[0-9a-f-]{36}\.(mkv|webm)$/

interface Live { id: string; path: string; file: WriteStream; blocker: number; failed: Error | null }

/**
 * The main process's half of a recording: it lists what can be recorded, hands the chosen screen to the
 * window, and writes what comes back straight to disk, so a crash loses a second at most.
 */
export class Recorder {
  private live: Live | null = null
  private armed: { source: string; sound: boolean } | null = null

  constructor(private readonly deps: { dir: string; win(): BrowserWindow | null; describe(path: string): Promise<FileInfo>; onStopKeys(): void }) {
    session.defaultSession.setDisplayMediaRequestHandler((_request, done) => {
      const want = this.armed
      this.armed = null
      // Nothing is ever handed out unless a recording was just asked for through Orrery's own button.
      if (!want) return done(null)
      void desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } }).then((all) => {
        const video = all.find((s) => s.id === want.source)
        done(video ? { video, ...(want.sound && { audio: 'loopback' as const }) } : null)
      }, () => done(null))
    })
  }

  get active(): boolean { return this.live !== null }

  /** One kind at a time: Windows needs seconds to draw every open window, and that is wasted when a whole screen is wanted. */
  async sources(kind: Source['kind']): Promise<Source[]> {
    const displays = screen.getAllDisplays()
    const all = await desktopCapturer.getSources({ types: [kind], thumbnailSize: { width: 960, height: 600 } })
    return all.filter((s) => !s.thumbnail.isEmpty()).map((s) => {
      const d = kind === 'screen' ? displays.find((x) => String(x.id) === s.display_id) : undefined
      const n = s.thumbnail.getSize()
      return {
        id: s.id, kind, name: kind === 'screen' ? (displays.length > 1 && d ? `Screen ${displays.indexOf(d) + 1}` : 'The whole screen') : s.name, picture: `data:image/jpeg;base64,${s.thumbnail.toJPEG(82).toString('base64')}`,
        width: n.width, height: n.height, size: d ? `${Math.round(d.size.width * d.scaleFactor)} × ${Math.round(d.size.height * d.scaleFactor)}` : ''
      }
    })
  }

  begin(o: z.output<typeof beginInput>): Begun {
    if (this.live) throw new Error('A recording is already running.')
    const id = randomUUID()
    const path = join(this.deps.dir, `recording-${Date.now()}-${id}.${o.ext}`)
    const file = createWriteStream(path, { flags: 'wx' })
    const live: Live = { id, path, file, blocker: powerSaveBlocker.start('prevent-display-sleep'), failed: null }
    file.on('error', (e) => { live.failed = e })
    this.live = live
    this.armed = { source: o.source, sound: o.sound }
    const win = this.deps.win()
    // A minimised window would otherwise be slowed down, and the recording with it.
    win?.webContents.setBackgroundThrottling(false)
    // Keeps Orrery out of the picture, unless Orrery is what is being recorded.
    if (win && win.getMediaSourceId().split(':')[1] !== o.source.split(':')[1]) win.setContentProtection(true)
    return { id, hotkey: globalShortcut.register(STOP_KEYS, this.deps.onStopKeys) ? 'Ctrl+Shift+F9' : null }
  }

  hide(): void { this.deps.win()?.minimize() }

  async chunk(id: string, bytes: Uint8Array): Promise<void> {
    const live = this.need(id)
    if (live.failed) throw this.explain(live.failed)
    // Waiting here keeps a slow disk from filling the memory.
    if (!live.file.write(bytes)) await new Promise<void>((r) => { live.file.once('drain', r); live.file.once('error', () => r()) })
  }

  async end(id: string): Promise<FileInfo> {
    const live = this.need(id)
    await new Promise<void>((r) => { live.file.once('error', () => r()); live.file.end(() => r()) })
    this.settle()
    if (live.failed) throw this.explain(live.failed)
    if (statSync(live.path).size === 0) { rmSync(live.path, { force: true }); throw new Error('Nothing was recorded. The screen or window may have closed.') }
    return this.deps.describe(live.path)
  }

  /** Throws a recording away: one that never began, or one the person does not want. */
  discard(path: string): void {
    if (this.live && (path === this.live.id || path === this.live.path)) { const { file, path: p } = this.live; this.settle(); file.destroy(); setTimeout(() => rmSync(p, { force: true, maxRetries: 5, retryDelay: 100 }), 50); return }
    if (this.leftovers().some((l) => l.path === path)) rmSync(path, { force: true, maxRetries: 5, retryDelay: 100 })
  }

  /** Recordings that were never turned into a video, because Orrery or the PC stopped first. */
  leftovers(): Leftover[] {
    return readdirSync(this.deps.dir).flatMap((name) => {
      const m = NAME.exec(name)
      const path = join(this.deps.dir, name)
      if (!m || path === this.live?.path) return []
      const { size } = statSync(path)
      return size ? [{ path, name, size, at: Number(m[1]) }] : []
    })
  }

  private settle(): void {
    if (!this.live) return
    powerSaveBlocker.stop(this.live.blocker)
    globalShortcut.unregister(STOP_KEYS)
    this.live = null
    this.armed = null
    const win = this.deps.win()
    if (!win || win.isDestroyed()) return
    win.setContentProtection(false)
    win.webContents.setBackgroundThrottling(true)
    if (win.isMinimized()) win.restore()
  }
  private need(id: string): Live {
    if (!this.live || this.live.id !== id) throw new Error('That recording is no longer running.')
    return this.live
  }
  private explain(e: Error): Error {
    return new Error((e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'The drive is full, so the recording stopped. What was recorded before that is kept.' : `The recording could not be written. ${e.message}`)
  }
}
