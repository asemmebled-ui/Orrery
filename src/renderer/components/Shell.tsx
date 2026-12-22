import { elapsed, stopRecording, useRecording } from '../lib/recording'
import { formatTime } from '../../shared/time'
import type { PastJob } from '../../shared/ipc'
import { useEffect, useState } from 'react'
import { CATEGORIES, categoryById } from '../../shared/categories'
import { plural, shortenName } from '../../shared/format'
import { SHORTCUTS, type ShortcutId } from '../../shared/state'
import { Row } from '../home/ListView'
import { keysFor } from '../lib/keys'
import { isBuilt, toolById, tools } from '../lib/registry'
import { call, patchSettings, useUi } from '../lib/store'
import { Dial } from './Dial'
import { GLYPH, Icon, Mark, MiniConstellation } from './Icon'

export function TitleBar() {
  const route = useUi((s) => s.route)
  const { homeView, shortcuts } = useUi((s) => s.app.settings)
  const { go, openPalette } = useUi.getState()
  const tool = route.screen === 'tool' ? toolById(route.id) : null
  const other = homeView === 'chart' ? 'list' : 'chart'
  return (
    <div className="titlebar">
      <button className="brand display" onClick={() => go({ screen: 'home' })} aria-label="Orrery, go home"><Mark />Orrery</button>
      {route.screen !== 'home' && <span className="crumb"><span className="truncate">{tool ? `${categoryById(tool.category).name} / ${tool.name}` : 'Settings'}</span></span>}
      <button className="find" onClick={() => openPalette()}>Find a tool<kbd>{keysFor('palette', shortcuts)}</kbd></button>
      <button className="icon-btn" title={`Show the ${other} (${keysFor('toggleView', shortcuts)})`} aria-label={`Show the ${other}`} onClick={() => { patchSettings({ homeView: other }); go({ screen: 'home' }) }}><Icon path={GLYPH[other]} /></button>
      <button className="icon-btn" title="Shortcuts (?)" aria-label="Shortcuts" onClick={() => useUi.setState({ help: true })}><Icon path={GLYPH.help} /></button>
      <button className="icon-btn" title="Settings" aria-label="Settings" aria-pressed={route.screen === 'settings'} onClick={() => go({ screen: 'settings' })}><Icon path={GLYPH.settings} /></button>
    </div>
  )
}

/** Greenwich mean sidereal time: where the sky is pointing right now. */
export function siderealTime(ms: number): string {
  const days = ms / 86_400_000 - 10_957.5
  const hours = (((18.697374558 + 24.06570982441908 * days) % 24) + 24) % 24
  const minutes = Math.floor(hours * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}h ${String(minutes % 60).padStart(2, '0')}m`
}

function Clock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000)
    return () => clearInterval(timer)
  }, [])
  return <span className="coords mono" title="Greenwich sidereal time">GMST {siderealTime(now)}</span>
}

export function StatusBar() {
  const hinted = useUi((s) => (s.hinted ? toolById(s.hinted) : undefined))
  const jobs = useUi((s) => s.jobs)
  const open = useUi((s) => s.jobsOpen)
  const running = jobs.filter((j) => j.status === 'running')
  const active = running.length + jobs.filter((j) => j.status === 'queued').length
  const known = running.filter((j) => j.progress !== null)
  const overall = known.length ? known.reduce((n, j) => n + j.progress!, 0) / known.length : null
  return (
    <footer className="statusbar">
      <span className="hint truncate">
        {hinted ? <><span className="mono">{String(hinted.number).padStart(2, '0')}</span>&ensp;<b>{hinted.name}</b>&ensp;{isBuilt(hinted.id) ? hinted.description : `Not built yet. ${hinted.description}`}</> : 'Drop a file anywhere to see what can use it.'}
      </span>
      <RecordingChip />
      <Clock />
      <button className="jobs-button" data-active={active > 0} aria-expanded={open} onClick={() => useUi.setState({ jobsOpen: !open })}>
        {active > 0 && <Dial progress={overall} status="running" size={22} label="All jobs" />}
        {active ? `${plural(active, 'job')} running` : 'Jobs'}
      </button>
    </footer>
  )
}

/** Shown in every screen while something is being recorded. */
function RecordingChip() {
  const s = useRecording()
  const [now, setNow] = useState(() => Date.now())
  const on = s.phase === 'running' || s.phase === 'paused'
  useEffect(() => {
    window.addEventListener('orrery:stop-recording', stopRecording)
    return () => window.removeEventListener('orrery:stop-recording', stopRecording)
  }, [])
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [on])
  if (!on) return null
  return <button className="rec-chip" title="Stop and save the recording" onClick={stopRecording}><span aria-hidden="true" />{s.phase === 'paused' ? 'Paused' : 'Recording'} <span className="mono">{formatTime(elapsed(s, Math.max(now, s.since)) / 1000, 0)}</span> Stop</button>
}

export function JobsPanel() {
  const jobs = useUi((s) => s.jobs)
  const kept = useUi((s) => s.app.settings.jobHistory)
  const [past, setPast] = useState<PastJob[]>([])
  useEffect(() => { void call('history:list').then((l) => { if (l) setPast(l) }); return window.orrery.on('history', setPast) }, [])
  const show = (toolId: string, jobId: string): void => {
    useUi.getState().setToolJob(toolId, jobId)
    useUi.setState({ route: { screen: 'tool', id: toolId }, jobsOpen: false, held: [] })
  }
  const act = (label: string, path: string, run: () => void) => <button className="icon-btn" title={label} aria-label={label} onClick={run}><Icon path={path} size={16} /></button>
  return (
    <section className="jobs-panel" aria-label="Jobs">
      <header>
        <h2 className="display">Jobs</h2>
        {jobs.some((j) => j.finishedAt) && <button className="btn quiet small" onClick={() => void call('jobs:clear')}>Clear finished</button>}
      </header>
      {jobs.length > 0 && (
        <ul aria-label="Now">
          {jobs.map((j) => {
            const live = j.status === 'queued' || j.status === 'running'
            const again = !live && (j.status !== 'done' || toolById(j.toolId)?.history !== false)
            return (
              <li key={j.id}>
                <Dial progress={j.progress} status={j.status} />
                <div>
                  <div className="truncate" title={j.title}>{shortenName(j.title, 34)}</div>
                  <div className="dim truncate">{toolById(j.toolId)?.name}. {j.error?.message ?? j.note}</div>
                </div>
                <div className="job-actions">
                  {live && act(`Cancel ${j.title}`, GLYPH.close, () => void call('jobs:cancel', j.id))}
                  {!live && j.outputs[0] && act('Show in folder', GLYPH.folder, () => void call('files:reveal', j.outputs[0]!.path))}
                  {again && act(j.status === 'done' ? 'Run again' : 'Try again', GLYPH.retry, () => void call('jobs:retry', j.id))}
                  {act('Open this job', GLYPH.open, () => show(j.toolId, j.id))}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {past.length > 0 && (
        <>
          <header className="earlier"><h3>Earlier</h3><button className="btn quiet small" onClick={() => void call('history:clear')}>Forget these</button></header>
          <ul aria-label="Earlier">
            {past.map((p) => (
              <li key={p.id}>
                <Dial progress={null} status={p.status} />
                <div>
                  <div className="truncate" title={[p.title, ...p.inputs].join('\n')}>{shortenName(p.title, 34)}</div>
                  <div className="dim truncate">{toolById(p.toolId)?.name}. {new Date(p.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </div>
                <div className="job-actions">
                  {p.outputs[0] && act('Show in folder', GLYPH.folder, () => void call('files:show', p.outputs[0]!))}
                  {p.options && act('Run again', GLYPH.retry, () => void call('history:again', p.id).then((id) => { if (id) useUi.getState().setToolJob(p.toolId, id) }))}
                  {act('Open this tool', GLYPH.open, () => { useUi.setState({ jobsOpen: false }); useUi.getState().openTool(p.toolId) })}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {!jobs.length && !past.length && <p className="empty">Nothing has run yet. Jobs you start appear here, and you can leave a tool while it works.{!kept && ' Earlier jobs are not kept, because that is turned off in Settings.'}</p>}
    </section>
  )
}

/** Category sidebar beside every open tool. */
export function Rail({ toolId }: { toolId: string }) {
  const here = toolById(toolId)?.category
  const [open, setOpen] = useState<string | null>(null)
  const favourites = useUi((s) => s.app.favourites)
  const category = CATEGORIES.find((c) => c.id === open)
  return (
    <nav className="rail" aria-label="Tools" onPointerLeave={() => setOpen(null)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null) }}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(null) } }}>
      {CATEGORIES.map((c) => (
        <button key={c.id} data-here={c.id === here} aria-expanded={c.id === open} aria-label={c.name} title={c.name} onClick={() => setOpen(open === c.id ? null : c.id)}><MiniConstellation category={c} /></button>
      ))}
      {category && (
        <div className="flyout">
          <h2 className="display">{category.name}</h2>
          {tools.filter((t) => t.category === category.id).map((t) => <Row key={t.id} tool={t} favourite={favourites.includes(t.id)} />)}
        </div>
      )}
    </nav>
  )
}

export function CheatSheet() {
  const custom = useUi((s) => s.app.settings.shortcuts)
  const hotkey = useUi((s) => s.app.settings.hotkey)
  const close = (): void => useUi.setState({ help: false })
  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Shortcuts">
        <h2 className="display">Shortcuts</h2>
        <dl>
          {(Object.keys(SHORTCUTS) as ShortcutId[]).map((id) => [<dt key={id}>{SHORTCUTS[id].label}</dt>, <dd key={`${id}k`}><kbd>{keysFor(id, custom)}</kbd></dd>])}
          <dt>Go back or close</dt><dd><kbd>Esc</kbd></dd>
          <dt>Paste a file, picture or link</dt><dd><kbd>Ctrl+V</kbd></dd>
          {hotkey && <><dt>Summon Orrery from anywhere</dt><dd><kbd>{hotkey}</kbd></dd></>}
        </dl>
        <button className="btn" autoFocus style={{ marginTop: 18 }} onClick={close}>Close</button>
      </div>
    </div>
  )
}

export function Notices() {
  const notices = useUi((s) => s.notices)
  return <div className="notices" aria-live="polite">{notices.map((n) => <div key={n.id} className="notice" data-tone={n.tone} role={n.tone === 'error' ? 'alert' : 'status'}>{n.text}</div>)}</div>
}
