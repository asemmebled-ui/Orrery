import { useEffect, useRef, useState } from 'react'
import { formatBytes } from '../../shared/format'
import type { BinaryInfo, ModelState } from '../../shared/ipc'
import { MODELS } from '../../shared/models'
import { SHORTCUTS, THEMES, type ShortcutId } from '../../shared/state'
import { Check } from '../components/controls'
import { chordOf, keysFor } from '../lib/keys'
import { tick } from '../lib/sound'
import { call, patchSettings, useUi } from '../lib/store'

export function SettingsScreen() {
  const s = useUi((u) => u.app.settings)
  const info = useUi((u) => u.info)
  const [binaries, setBinaries] = useState<BinaryInfo[]>([])
  useEffect(() => { void call('app:binaries').then((b) => b && setBinaries(b)) }, [])

  const [explorer, setExplorer] = useState<'on' | 'off' | 'other' | null>(null)
  useEffect(() => { void call('explorer:state').then((s) => s && setExplorer(s)) }, [])

  const [models, setModels] = useState<ModelState[]>([])
  useEffect(() => { void call('models:list').then((m) => m && setModels(m)) }, [])
  const removeModel = async (id: ModelState['id']): Promise<void> => {
    if (!(await call('models:remove', id))) return
    const fresh = await call('models:list')
    if (fresh) setModels(fresh)
  }

  const pickFolder = async (): Promise<void> => {
    const dir = await call('files:pickFolder')
    if (dir) patchSettings({ outputDir: dir })
  }
  const setHotkey = async (hotkey: string, which: 'hotkey' | 'captureHotkey' = 'hotkey'): Promise<void> => {
    if (hotkey && hotkey === (which === 'hotkey' ? s.captureHotkey : s.hotkey)) return useUi.getState().notify(`${hotkey} is already used for the other one.`, 'error')
    const next = await call('settings:patch', { [which]: hotkey })
    if (next) useUi.setState({ app: next })
    const fresh = await call('app:info')
    if (fresh) useUi.setState({ info: fresh })
  }
  const setShortcut = (id: ShortcutId, keys: string): void => {
    const clash = (Object.keys(SHORTCUTS) as ShortcutId[]).find((o) => o !== id && keysFor(o, s.shortcuts) === keys)
    if (clash) return useUi.getState().notify(`${keys} is already used for “${SHORTCUTS[clash].label}”.`, 'error')
    patchSettings({ shortcuts: { ...s.shortcuts, [id]: keys } })
  }
  const exportAll = async (): Promise<void> => {
    const path = await call('settings:export')
    if (path) useUi.getState().notify(`Settings saved to ${path}`)
  }
  const importAll = async (): Promise<void> => {
    if (await call('settings:import')) useUi.getState().notify('Settings imported.')
  }

  return (
    <div className="settings-page">
      <div>
        <h1 className="display">Settings</h1>
        <section>
          <h2 className="display">Appearance</h2>
          <div className="body">
            <div className="themes" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.id} className="theme-card" role="radio" aria-checked={s.theme === t.id} onClick={() => { tick(); patchSettings({ theme: t.id }) }}>
                  <svg className="sample" data-theme={t.id} viewBox="0 0 190 62" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                    <g fill="none" stroke="var(--accent)" strokeWidth="1"><circle cx="150" cy="31" r="44" opacity="0.4" /><circle cx="150" cy="31" r="27" opacity="0.6" /><path d="M20 42 52 18 88 34 122 14" /></g>
                    <g fill="var(--star)"><circle cx="20" cy="42" r="3" /><circle cx="52" cy="18" r="4" /><circle cx="88" cy="34" r="3" /><circle cx="122" cy="14" r="3" /></g>
                    <circle cx="150" cy="31" r="8" fill="var(--accent)" /><circle cx="131" cy="50" r="4" fill="var(--signal)" />
                  </svg>
                  <span className="about">{t.name}<small>{t.note}</small></span>
                </button>
              ))}
            </div>
            <Check checked={s.reduceMotion} onChange={(reduceMotion) => patchSettings({ reduceMotion })} note="Also follows the Windows animation setting.">Reduce motion</Check>
            <Check checked={s.clicks} onChange={(clicks) => { patchSettings({ clicks }); if (clicks) setTimeout(tick, 60) }}>Soft mechanical clicks</Check>
          </div>
        </section>
        <section>
          <h2 className="display">Files</h2>
          <div className="body">
            <div className="setting-row">
              <div>Output folder<small className="selectable">{s.outputDir ?? info?.defaultOutputDir}</small></div>
              <div className="row">{s.outputDir && <button className="btn small" onClick={() => patchSettings({ outputDir: null })}>Reset</button>}<button className="btn small" onClick={() => void pickFolder()}>Change</button></div>
            </div>
            <Check checked={s.jobHistory} onChange={(jobHistory) => { patchSettings({ jobHistory }); if (!jobHistory) void call('history:clear') }} note="File names and settings of finished jobs, on this PC only. Tools that see passwords or private text are never included.">Remember earlier jobs, to run them again</Check>
            <p className="dim">Originals are never changed. A new name is used if a file already exists.</p>
          </div>
        </section>
        <section>
          <h2 className="display">Window</h2>
          <div className="body">
            <Check checked={s.closeToTray} onChange={(closeToTray) => patchSettings({ closeToTray })} note="The summon hotkey works only while Orrery is running.">Keep running in the tray when closed</Check>
            {info?.packaged && <Check checked={s.startWithWindows} onChange={(startWithWindows) => patchSettings({ startWithWindows })}>Start with Windows, in the tray</Check>}
            {info?.packaged && explorer && (
              <Check checked={explorer === 'on'} onChange={(on) => void call('explorer:set', on).then((s) => s && setExplorer(s))} note={explorer === 'other' ? 'It is there now, but opens a different copy of Orrery. Turn this on to use this one.' : 'Adds “Open in Orrery” for files and folders. Asks before anything is changed.'}>Entry in Explorer’s right-click menu</Check>
            )}
            <div className="setting-row">
              <div>Summon from anywhere<small>{!s.hotkey ? 'Off' : info?.hotkeyActive ? 'Opens the command palette over any program.' : 'Not working: Windows or another program already uses these keys. Choose others.'}</small></div>
              <div className="row">{s.hotkey && <button className="btn small" onClick={() => void setHotkey('')}>Turn off</button>}<KeyCapture value={s.hotkey || 'Set keys'} label="Summon hotkey" needsModifier onCapture={(k) => void setHotkey(k)} /></div>
            </div>
            <div className="setting-row">
              <div>Take a screenshot from anywhere<small>{!s.captureHotkey ? 'Off' : info?.captureActive ? 'Freezes the screen so you can draw a rectangle on it.' : 'Not working: Windows or another program already uses these keys. Choose others.'}</small></div>
              <div className="row">{s.captureHotkey && <button className="btn small" onClick={() => void setHotkey('', 'captureHotkey')}>Turn off</button>}<KeyCapture value={s.captureHotkey || 'Set keys'} label="Screenshot hotkey" needsModifier onCapture={(k) => void setHotkey(k, 'captureHotkey')} /></div>
            </div>
          </div>
        </section>
        <section>
          <h2 className="display">Shortcuts</h2>
          <div className="body">
            {(Object.keys(SHORTCUTS) as ShortcutId[]).map((id) => (
              <div className="setting-row" key={id}>
                <div>{SHORTCUTS[id].label}</div>
                <KeyCapture value={keysFor(id, s.shortcuts)} label={SHORTCUTS[id].label} onCapture={(k) => setShortcut(id, k)} />
              </div>
            ))}
            {Object.keys(s.shortcuts).length > 0 && <div><button className="btn small" onClick={() => patchSettings({ shortcuts: {} })}>Reset all shortcuts</button></div>}
          </div>
        </section>
        <section>
          <h2 className="display">Bundled programs</h2>
          <table className="table"><tbody>
            {binaries.map((b) => <tr key={b.name}><td>{b.name}</td><td className="dim">{b.note}</td><td>{b.name === 'yt-dlp' && <UpdateButton onDone={() => void call('app:binaries').then((x) => x && setBinaries(x))} />}</td><td className="mono">{b.version ?? 'Missing'}</td></tr>)}
          </tbody></table>
        </section>
        <section>
          <h2 className="display">Models</h2>
          <div className="body">
            {models.map((m) => (
              <div className="setting-row" key={m.id}>
                <div>{MODELS[m.id].name}<small>{MODELS[m.id].use}. {m.ready ? 'Runs on this PC.' : m.used ? 'Partly fetched.' : `Not fetched yet. It is ${formatBytes(MODELS[m.id].size)}.`}</small></div>
                <div className="row"><span className="mono">{m.used ? formatBytes(m.used) : ''}</span>{m.used > 0 && <button className="btn small" aria-label={`Remove ${MODELS[m.id].name}`} onClick={() => void removeModel(m.id)}>Remove</button>}</div>
              </div>
            ))}
            <p className="dim">Storage used by models: <span className="mono">{formatBytes(models.reduce((n, m) => n + m.used, 0))}</span></p>
          </div>
        </section>
        <section>
          <h2 className="display">Backup</h2>
          <div className="body">
            <div className="setting-row">
              <div>Settings, favourites and presets<small>Importing replaces what is here now.</small></div>
              <div className="row"><button className="btn small" onClick={() => void exportAll()}>Export</button><button className="btn small" onClick={() => void importAll()}>Import</button></div>
            </div>
            <div className="setting-row">
              <div>Other people’s work<small>Orrery is built on many free programs and packages. Their licences are in its folder.</small></div>
              <button className="btn small" onClick={() => void call('licences:open')}>Open the licences</button>
            </div>
            <p className="dim">Orrery <span className="mono">{info?.version}</span></p>
          </div>
        </section>
      </div>
    </div>
  )
}

/** Sites change often, so this one program updates by itself. The others come with new versions of Orrery. */
function UpdateButton({ onDone }: { onDone: () => void }) {
  const [id, setId] = useState<string | null>(null)
  const job = useUi((s) => s.jobs.find((j) => j.id === id))
  const busy = job?.status === 'queued' || job?.status === 'running'
  const finished = job?.status === 'done' || job?.status === 'failed'
  const said = useRef<string | null>(null)
  useEffect(() => {
    if (!job || !finished || said.current === job.id) return
    said.current = job.id
    const d = job.data as { version: string; changed: boolean } | null
    useUi.getState().notify(job.status === 'failed' ? `${job.error!.message} ${job.error!.hint}` : d?.changed ? `yt-dlp is now ${d.version}.` : `yt-dlp ${d?.version} is already the newest.`, job.status === 'failed' ? 'error' : 'info')
    onDone()
  }, [job, finished, onDone])
  return <button className="btn small" disabled={busy} onClick={() => void call('jobs:start', { toolId: 'youtube-downloader', files: [], options: { update: true }, title: 'Update yt-dlp' }).then((x) => { if (x) setId(x) })}>{busy ? 'Updating' : 'Update'}</button>
}

function KeyCapture({ value, label, onCapture, needsModifier = false }: { value: string; label: string; onCapture: (keys: string) => void; needsModifier?: boolean }) {
  const [listening, setListening] = useState(false)
  return (
    <button
      className="btn small mono capture" data-listening={listening} aria-label={`${label}: ${value}. Press to change.`} onClick={() => setListening(true)} onBlur={() => setListening(false)}
      onKeyDown={(e) => {
        if (!listening) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') return setListening(false)
        const keys = chordOf(e.nativeEvent)
        if (!keys) return
        if (needsModifier && !/^(Ctrl|Alt|Super)\+/.test(keys)) return useUi.getState().notify('Include Ctrl or Alt, so it does not get in the way of typing.', 'error')
        setListening(false)
        onCapture(keys)
      }}
    >{listening ? 'Press keys' : value}</button>
  )
}
