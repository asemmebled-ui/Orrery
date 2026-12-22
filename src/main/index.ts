import { app, BrowserWindow, clipboard, dialog, globalShortcut, Menu, nativeImage, safeStorage, shell, Tray, utilityProcess, type IpcMainInvokeEvent } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Events } from '../shared/ipc'
import { plural } from '../shared/format'
import { isGuarded } from '../shared/guard'
import { MODELS } from '../shared/models'
import type { ToolManifest } from '../shared/manifest'
import type { Settings, ThemeId } from '../shared/state'
import type { FromWorker } from '../shared/worker-protocol'
import { binaryInfo, dropDeadRuns, dropOlderCopy, dropStale, filesGone } from './binaries'
import { modelPaths, modelStates } from './models'
import { readClipboard } from './clip-reader'
import { ClipHistory } from './clips'
import { Capture, FocusTimer } from './panels'
import { FileRegistry, savePastedImage } from './files'
import { History } from './history'
import { ExplorerEntry, KEYS, openedFrom } from './explorer'
import { registerIpc } from './ipc'
import { Notes } from './notes'
import { printPage } from './print'
import { Queries } from './queries'
import { JobQueue, type WorkerHandle } from './jobs'
import { APP_ORIGIN, registerScheme, secureSession, serveApp } from './protocol'
import { Recorder } from './recorder'
import { Store } from './store'

const here = dirname(fileURLToPath(import.meta.url))
const manifests = Object.values(import.meta.glob<{ default: ToolManifest }>('../tools/*/manifest.ts', { eager: true })).map((m) => m.default)
const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined
const devOrigin = devUrl ? new URL(devUrl).origin : null

/** The native window buttons are drawn by Windows, so they need plain colours to match each theme. */
const CHROME: Record<ThemeId, { bar: string; symbol: string }> = {
  observatory: { bar: '#0b1524', symbol: '#d9cfb8' },
  atlas: { bar: '#e2d3b3', symbol: '#2b2620' },
  'deep-field': { bar: '#07070d', symbol: '#dcd7e6' },
  signal: { bar: '#06100b', symbol: '#8fe8a8' },
  uranohoshi: { bar: '#d3ecf8', symbol: '#0d3553' }
}
const BAR_HEIGHT = 38

registerScheme()
// Tests use their own profile so they never read or change real settings.
if (process.env['ORRERY_PROFILE']) app.setPath('userData', process.env['ORRERY_PROFILE'])
app.setAppUserModelId('local.orrery.app')

/** Files Explorer handed over, waiting for the window to take them. */
const waiting = openedFrom(process.argv)
// A second start passes its files to the first one and ends. Windows may reorder a command line, so they travel as data.
if (!app.requestSingleInstanceLock({ open: waiting })) app.quit()
else void app.whenReady().then(start)

let quitting = false

function start(): void {
  let win: BrowserWindow | null = null
  let hotkeyActive = false
  let captureActive = false
  const binDir = app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')
  const iconPath = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build', 'icon.png')
  const tempRoot = join(app.getPath('temp'), 'Orrery', String(process.pid))
  dropDeadRuns(dirname(tempRoot))
  mkdirSync(tempRoot, { recursive: true })

  const send = <E extends keyof Events>(event: E, payload: Events[E]): void => {
    if (win && !win.isDestroyed()) win.webContents.send(event, payload)
  }
  const files = new FileRegistry()
  const store = new Store(join(app.getPath('userData'), 'orrery.json'), (s) => send('state', s))
  const defaultOutputDir = join(app.getPath('downloads'), 'Orrery')
  /** Only files a job produced may be opened, so the interface cannot be tricked into running something else. */
  const produced = new Set<string>()

  const userBinDir = join(app.getPath('userData'), 'bin')
  const modelsDir = join(app.getPath('userData'), 'models')
  const resumeDir = join(app.getPath('userData'), 'unfinished')
  const cacheDir = join(tempRoot, 'lookups')
  mkdirSync(cacheDir, { recursive: true })
  mkdirSync(resumeDir, { recursive: true })
  dropStale(resumeDir, 7)
  dropOlderCopy(binDir, userBinDir)
  const damaged = (): boolean => app.isPackaged && filesGone(binDir, join(process.resourcesPath, 'app.asar.unpacked'))
  const queries = new Queries({ damaged, spawnWorker, describe: (p) => files.describe(p), binDir, userBinDir, tempDir: cacheDir })

  const notes = new Notes(join(app.getPath('userData'), 'notes'))
  const cleared = new Set<string>()
  const history = new History(join(app.getPath('userData'), 'history.json'), manifests, () => store.get().settings.jobHistory, () => send('history', history.view(jobs.list().map((j) => j.id))))
  const jobs = new JobQueue({
    damaged,
    tools: manifests,
    binDir,
    userBinDir,
    resumeDir,
    tempRoot,
    outputDirFor: (id) => store.get().settings.toolOutputDirs[id] ?? store.get().settings.outputDir ?? defaultOutputDir,
    describe: (p) => files.describe(p),
    spawnWorker,
    onChange: (list) => {
      for (const j of list) for (const o of j.outputs) produced.add(o.path)
      for (const j of list) history.record(j, jobs.optionsOf(j.id))
      // The raw recording has done its work once the video is saved.
      for (const j of list) if (j.toolId === 'screen-recorder' && j.status === 'done' && !cleared.has(j.id)) { cleared.add(j.id); recorder.discard(j.inputs[0]!) }
      send('jobs', list)
      const active = list.filter((j) => j.status === 'running')
      const known = active.filter((j) => j.progress !== null)
      win?.setProgressBar(active.length === 0 ? -1 : known.length ? known.reduce((n, j) => n + (j.progress ?? 0), 0) / known.length : 2)
    }
  })

  // The portable program unpacks itself somewhere temporary, so its own place is the one to remember.
  const explorer = new ExplorerEntry(process.env['PORTABLE_EXECUTABLE_FILE'] ?? app.getPath('exe'))

  secureSession(devOrigin)
  const where = { preload: join(here, '../preload/panel.cjs'), page: (name: string) => (devUrl ? new URL(`${name}.html`, devUrl).href : `${APP_ORIGIN}/${name}.html`), win: () => win, theme: () => store.get().settings.theme }
  const capture = new Capture(where, {
    save: async (png) => files.describe(await savePastedImage(join(tempRoot, 'pasted'), png, 'Screenshot')),
    onDone: (f) => { show(); send('captured', f) }, onError: (m) => { show(); send('problem', m) }
  })
  const timer = new FocusTimer(where, join(app.getPath('userData'), 'focus.json'), { onState: (focus) => send('focus', { focus, mini: timer.miniOpen }), showMain: () => { show(); send('open', 'focus-timer') } })
  const clips = new ClipHistory({ file: join(app.getPath('userData'), 'clipboard.bin'), read: readClipboard, lock: (t) => safeStorage.encryptString(t), unlock: (b) => safeStorage.decryptString(b), onChange: () => send('clips', clips.view()) })
  void clips.load().then(() => { if (store.get().settings.clipboardHistory) void clips.start(); else send('clips', clips.view()) })
  const recorder = new Recorder({ dir: resumeDir, win: () => win, describe: (p) => files.describe(p), onStopKeys: () => send('stopRecording', null) })
  serveApp(join(here, '../renderer'), files)

  const isTrusted = (e: IpcMainInvokeEvent): boolean => {
    const frame = e.senderFrame
    if (!frame || !win || e.sender !== win.webContents || frame !== win.webContents.mainFrame) return false
    return frame.url.startsWith(`${APP_ORIGIN}/`) || (devOrigin !== null && frame.url.startsWith(devOrigin))
  }
  const mustBeProduced = (path: string): string => {
    if (!produced.has(path)) throw new Error('Orrery can only open files it made.')
    return path
  }

  registerIpc({
    'app:info': () => ({ version: app.getVersion(), defaultOutputDir, packaged: app.isPackaged, hotkeyActive, captureActive }),
    'app:binaries': () => binaryInfo(binDir, userBinDir),
    'models:list': () => modelStates(modelsDir),
    'models:remove': async (id) => {
      if (jobs.list().some((j) => j.status === 'running' && j.toolId === (id === 'cutout' ? 'background-remover' : 'image-upscaler'))) throw new Error(`${MODELS[id].use} is using this model. Wait for it to finish, or stop it first.`)
      const there = modelPaths(modelsDir, id)
      if (!there.length) return true
      const choice = await dialog.showMessageBox(win!, { type: 'question', buttons: ['Move to the Recycle Bin', 'Cancel'], defaultId: 1, cancelId: 1, message: `Remove ${MODELS[id].name}?`, detail: `${MODELS[id].use} will fetch it again the next time you need it. This goes to the Recycle Bin:\n${there.join('\n')}` })
      if (choice.response !== 0) return false
      // A lookup may still have the file open.
      queries.stopAll()
      for (const p of there) await shell.trashItem(p)
      return true
    },
    'state:get': () => store.get(),
    'settings:patch': (patch) => {
      const before = store.get().settings
      store.patchSettings(patch)
      applySettings(store.get().settings, before)
      return store.get()
    },
    'settings:export': async () => {
      const r = await dialog.showSaveDialog(win!, { title: 'Export settings', defaultPath: 'orrery-settings.json', filters: [{ name: 'JSON', extensions: ['json'] }] })
      if (r.canceled || !r.filePath) return null
      writeFileSync(r.filePath, JSON.stringify(store.get(), null, 2))
      return r.filePath
    },
    'settings:import': async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Import settings', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] })
      const path = r.filePaths[0]
      if (r.canceled || !path) return false
      const before = store.get().settings
      try {
        store.import(readFileSync(path, 'utf8'))
      } catch {
        throw new Error('That file is not an Orrery settings export. Nothing was changed.')
      }
      applySettings(store.get().settings, before)
      return true
    },
    'usage:touch': (id) => store.touch(id),
    'favourite:toggle': (id) => store.toggleFavourite(id),
    'preset:save': (p) => store.savePreset(p.toolId, p.name, p.options),
    'preset:delete': (p) => store.deletePreset(p.toolId, p.id),
    'files:pick': async ({ extensions, multiple }) => {
      const all = extensions.length === 0 || extensions.includes('*')
      const r = await dialog.showOpenDialog(win!, {
        properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'],
        filters: [...(all ? [] : [{ name: 'Supported files', extensions }]), { name: 'All files', extensions: ['*'] }]
      })
      return Promise.all(r.filePaths.map((p) => files.describe(p)))
    },
    'files:pickFolder': async () => {
      const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] })
      return r.canceled ? null : (r.filePaths[0] ?? null)
    },
    'files:describe': async (paths) => {
      const found = await Promise.allSettled(paths.map((p) => files.describe(p)))
      const good = found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []))
      if (!good.length && paths.length) throw new Error(paths.length === 1 ? 'That is not a file or folder Orrery can read.' : 'None of those could be read as files.')
      return good
    },
    'files:handed': async () => {
      const found = await Promise.allSettled(waiting.splice(0).map((p) => files.describe(p)))
      return found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []))
    },
    'explorer:state': () => explorer.state(),
    'licences:open': async () => {
      const problem = await shell.openPath(app.isPackaged ? join(process.resourcesPath, 'licences') : join(app.getAppPath(), 'licences'))
      if (problem) throw new Error(problem)
    },
    'explorer:set': async (on) => {
      const choice = await dialog.showMessageBox(win!, {
        type: 'question', buttons: [on ? 'Add it' : 'Remove it', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true,
        message: on ? 'Add “Open in Orrery” to the right-click menu?' : 'Remove “Open in Orrery” from the right-click menu?',
        detail: `This ${on ? 'adds' : 'deletes'} two keys in your own part of the Windows registry, and nothing else:\n\n${KEYS.join('\n')}\n\n${on ? 'In Windows 11 it is under “Show more options”. Turning this off, or uninstalling Orrery, removes them.' : 'Your files are not affected.'}`
      })
      if (choice.response === 0) await (on ? explorer.add() : explorer.remove())
      return explorer.state()
    },
    'files:saveClipboardImage': async (bytes) => files.describe(await savePastedImage(join(tempRoot, 'pasted'), bytes)),
    'files:open': async (path) => {
      const problem = await shell.openPath(mustBeProduced(path))
      if (problem) throw new Error(problem)
    },
    'files:reveal': (path) => shell.showItemInFolder(mustBeProduced(path)),
    'files:copy': async (paths) => {
      paths.forEach(mustBeProduced)
      // Paths travel in an environment variable, and "|" cannot appear in one, so nothing is ever parsed as a command.
      await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Set-Clipboard -LiteralPath ($env:ORRERY_COPY -split '\\|')"], {
        windowsHide: true, env: { ...process.env, ORRERY_COPY: paths.join('|') }
      })
    },
    'page:pdf': async ({ html }) => files.describe(await printPage(join(tempRoot, 'printed'), html)),
    'files:show': (path) => shell.showItemInFolder(path),
    'files:trash': async ({ paths, why }) => {
      const list = paths.map((p) => resolve(p))
      const guarded = list.find((p) => isGuarded(p))
      if (guarded) throw new Error(`${guarded} belongs to Windows or holds everything you have, so Orrery will not remove it.`)
      const many = list.length > 20
      const choice = await dialog.showMessageBox(win!, {
        type: 'warning', buttons: ['Move to the Recycle Bin', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
        message: `Move ${plural(list.length, 'item')} to the Recycle Bin?`, detail: `${why}\n\n${list.slice(0, 20).join('\n')}${many ? `\n\nand ${list.length - 20} more, all marked in the list in Orrery.` : ''}`
      })
      if (choice.response !== 0) return []
      const gone: string[] = []
      let problem = ''
      // trashItem never deletes for good: where there is no Recycle Bin, it fails instead.
      for (const p of list) await shell.trashItem(p).then(() => gone.push(p), (e: unknown) => { problem ||= `${p}: ${e instanceof Error ? e.message : String(e)}` })
      if (!gone.length) throw new Error(`Nothing was removed. ${problem} Drives without a Recycle Bin, such as some network and USB drives, are left alone.`)
      return gone
    },
    'tool:query': ({ toolId, name, input, key }) => queries.ask(toolId, name, input, key),
    'link:open': async (url) => {
      const choice = await dialog.showMessageBox(win!, { type: 'question', buttons: ['Open', 'Cancel'], defaultId: 0, cancelId: 1, message: 'Open this address in your browser?', detail: url })
      if (choice.response === 0) await shell.openExternal(url)
    },
    'notes:list': () => notes.list(),
    'notes:save': ({ id, text }) => notes.save(id, text),
    'notes:remove': async (id) => {
      await notes.settled()
      const text = (await notes.list()).find((n) => n.id === id)?.text ?? ''
      if (text.trim()) {
        const choice = await dialog.showMessageBox(win!, { type: 'warning', buttons: ['Move to the Recycle Bin', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true, message: 'Remove this note?', detail: `${text.trim().slice(0, 200)}${text.trim().length > 200 ? '…' : ''}\n\nIt goes to the Recycle Bin as ${id}.md.` })
        if (choice.response !== 0) return false
      }
      await shell.trashItem(notes.path(id)).catch((e: unknown) => { if (text.trim()) throw e })
      return true
    },
    'capture:start': ({ wait }) => capture.start(true, wait),
    'clips:view': () => clips.view(),
    'clips:pause': (on) => clips.pause(on),
    'clips:pin': ({ id, on }) => clips.pin(id, on),
    'clips:remove': (id) => clips.remove(id),
    'clips:clear': async () => {
      const pinned = clips.view().list.some((c) => c.pinned)
      const buttons = pinned ? ['Delete all but the pinned', 'Delete everything', 'Cancel'] : ['Delete everything', 'Cancel']
      const choice = await dialog.showMessageBox(win!, { type: 'warning', buttons, defaultId: buttons.length - 1, cancelId: buttons.length - 1, noLink: true, message: 'Delete the clipboard history?', detail: 'It is erased for good, not moved to the Recycle Bin, because it can hold private things.' })
      if (choice.response < buttons.length - 1) clips.clear(!pinned || choice.response === 1)
    },
    'clips:copy': async (id) => { const text = clips.copied(id); if (text === null) throw new Error('That is no longer in the list.'); await clipboard.writeText(text) },
    'focus:view': () => ({ focus: timer.get(), mini: timer.miniOpen }),
    'focus:act': (a) => timer.act(a),
    'record:sources': (kind) => recorder.sources(kind),
    'record:begin': (o) => recorder.begin(o),
    'record:hide': () => recorder.hide(),
    'record:chunk': ({ id, bytes }) => recorder.chunk(id, bytes),
    'record:end': (id) => recorder.end(id),
    'record:discard': (path) => recorder.discard(path),
    'record:leftovers': () => recorder.leftovers(),
    'jobs:list': () => jobs.list(),
    'jobs:start': ({ toolId, files: inputs, options, title }) => jobs.start(toolId, inputs, options, title),
    'jobs:cancel': (id) => jobs.cancel(id),
    'jobs:retry': (id) => jobs.retry(id),
    'jobs:clear': () => { jobs.clearFinished(); send('history', history.view(jobs.list().map((j) => j.id))) },
    'history:list': () => history.view(jobs.list().map((j) => j.id)),
    'history:again': (id) => {
      const p = history.find(id)
      if (!p?.options) throw new Error('The settings of that job were not kept. Open the tool and set it up again.')
      const gone = p.inputs.filter((f) => !existsSync(f))
      if (gone.length) throw new Error(`${gone.length === 1 ? `"${basename(gone[0]!)}" is` : `${gone.length} of its files are`} no longer where ${gone.length === 1 ? 'it was' : 'they were'}.`)
      return jobs.start(p.toolId, p.inputs, p.options, p.title)
    },
    'history:clear': () => history.clear()
  }, isTrusted)

  function createWindow(): void {
    const theme = CHROME[store.get().settings.theme]
    win = new BrowserWindow({
      width: 1360, height: 820, minWidth: 960, minHeight: 600, show: false, title: 'Orrery', icon: iconPath,
      backgroundColor: theme.bar, titleBarStyle: 'hidden',
      titleBarOverlay: { color: theme.bar, symbolColor: theme.symbol, height: BAR_HEIGHT },
      webPreferences: { preload: join(here, '../preload/index.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false }
    })
    const hidden = process.argv.includes('--hidden')
    win.once('ready-to-show', () => { if (!hidden) win?.show() })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.on('will-attach-webview', (e) => e.preventDefault())
    win.on('close', (e) => {
      if (quitting || !store.get().settings.closeToTray) return
      e.preventDefault()
      win?.hide()
      if (!store.get().trayNoticeShown) {
        store.markTrayNotice()
        tray.displayBalloon({ title: 'Orrery is still running', content: 'Find it in the tray. You can change this in Settings.', iconType: 'info' })
      }
    })
    win.on('closed', () => {
      win = null
      if (!quitting) app.quit()
    })
    void win.loadURL(devUrl ?? `${APP_ORIGIN}/index.html`)
  }

  const show = (): void => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  const summon = (): void => {
    show()
    send('summon', null)
  }

  function applySettings(next: Settings, before: Settings | null): void {
    if (next.theme !== before?.theme) {
      const c = CHROME[next.theme]
      win?.setTitleBarOverlay({ color: c.bar, symbolColor: c.symbol, height: BAR_HEIGHT })
      win?.setBackgroundColor(c.bar)
    }
    if (next.hotkey !== before?.hotkey) {
      if (before?.hotkey) globalShortcut.unregister(before.hotkey)
      try {
        hotkeyActive = next.hotkey !== '' && globalShortcut.register(next.hotkey, summon)
      } catch {
        hotkeyActive = false
      }
    }
    if (next.captureHotkey !== before?.captureHotkey) {
      if (before?.captureHotkey) globalShortcut.unregister(before.captureHotkey)
      try { captureActive = next.captureHotkey !== '' && next.captureHotkey !== next.hotkey && globalShortcut.register(next.captureHotkey, () => void capture.start(false, 0)) } catch { captureActive = false }
    }
    if (before && next.clipboardHistory !== before.clipboardHistory) { if (next.clipboardHistory) void clips.start(); else clips.stop() }
    if (next.theme !== before?.theme && before) timer.retheme()
    if (app.isPackaged && before && next.startWithWindows !== before.startWithWindows) {
      app.setLoginItemSettings({ openAtLogin: next.startWithWindows, args: ['--hidden'] })
    }
  }

  Menu.setApplicationMenu(null)
  const tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16, quality: 'best' }))
  tray.setToolTip('Orrery')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Orrery', click: show },
    { label: 'Command palette', click: summon },
    { label: 'Take a screenshot', click: () => void capture.start(true, 0) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]))
  tray.on('click', show)

  createWindow()
  applySettings(store.get().settings, null)
  app.on('second-instance', (_e, _argv, _dir, extra) => {
    show()
    const open = (extra as { open?: unknown } | null)?.open
    if (!Array.isArray(open) || !open.length) return
    waiting.push(...open.filter((p) => typeof p === 'string'))
    send('handed', null)
  })

  let cleaned = false
  app.on('before-quit', (e) => {
    if (cleaned) return
    e.preventDefault()
    if (quitting) return
    if (recorder.active && win) {
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning', buttons: ['Keep recording', 'Stop and quit'], defaultId: 0, cancelId: 0,
        message: 'A recording is running', detail: 'What was recorded so far is kept. Open the screen recorder next time to save it as a video.'
      })
      if (choice === 0) return
    }
    if (jobs.activeCount > 0 && win) {
      const choice = dialog.showMessageBoxSync(win, {
        type: 'warning', buttons: ['Keep running', 'Stop jobs and quit'], defaultId: 0, cancelId: 0,
        message: 'Jobs are still running', detail: 'Quitting now stops them and removes unfinished output. Finished files are kept.'
      })
      if (choice === 0) return
    }
    quitting = true
    globalShortcut.unregisterAll()
    queries.shutdown()
    capture.close()
    timer.close()
    clips.stop()
    void Promise.all([jobs.shutdown(), notes.settled(), clips.settled()]).finally(() => {
      cleaned = true
      try { rmSync(tempRoot, { recursive: true, force: true, maxRetries: 2 }) } catch { /* Windows clears temp files later */ }
      tray.destroy()
      app.quit()
    })
  })
}

function spawnWorker(): WorkerHandle {
  const child = utilityProcess.fork(join(here, 'worker.js'), [], { serviceName: 'Orrery worker', stdio: 'ignore' })
  return {
    post: (m) => child.postMessage(m),
    onMessage: (l) => void child.on('message', (m: FromWorker) => l(m)),
    onExit: (l) => void child.on('exit', l),
    kill: () => {
      // Take any ffmpeg or yt-dlp it started down with it.
      if (child.pid) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => child.kill())
      else child.kill()
    }
  }
}

