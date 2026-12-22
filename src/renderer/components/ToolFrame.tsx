import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { FileInfo, JobView } from '../../shared/ipc'
import type { ToolManifest } from '../../shared/manifest'
import { formatBytes, plural, shortenName } from '../../shared/format'
import { SHOWS_DIRECTLY } from '../../shared/images'
import { toolsFor } from '../lib/registry'
import { call, describeAccepted, did, patchSettings, useUi } from '../lib/store'
import { tick } from '../lib/sound'
import { Dial } from './Dial'
import { GLYPH, Icon } from './Icon'

const NO_FILES: FileInfo[] = []

/** The files and latest job of a tool screen. */
export function useTool(tool: ToolManifest) {
  const files = useUi((s) => s.toolFiles[tool.id] ?? NO_FILES)
  const jobId = useUi((s) => s.toolJob[tool.id])
  const job = useUi((s) => s.jobs.find((j) => j.id === jobId))
  const start = async (options: Record<string, unknown>, chosen = files): Promise<void> => {
    tick()
    const id = await call('jobs:start', { toolId: tool.id, files: chosen.map((f) => f.path), options })
    if (id) useUi.getState().setToolJob(tool.id, id)
  }
  const busy = job?.status === 'queued' || job?.status === 'running'
  return { files, job, busy, start }
}

interface FrameProps {
  tool: ToolManifest
  children: ReactNode
  settings?: ReactNode
  action: { label: string; disabled?: boolean; why?: string; run: () => void }
  /** Hide the folder line for tools that make no files. */
  savesFiles?: boolean
}

/** The layout every tool shares: work area on the left, settings and one main button on the right. */
export function ToolFrame({ tool, children, settings, action, savesFiles = true }: FrameProps) {
  const favourite = useUi((s) => s.app.favourites.includes(tool.id))
  const latest = useRef(action)
  useEffect(() => { latest.current = action })
  useEffect(() => {
    const run = (): void => { if (!latest.current.disabled) latest.current.run() }
    window.addEventListener('orrery:run', run)
    return () => window.removeEventListener('orrery:run', run)
  }, [])
  return (
    <div className="tool">
      <header>
        <span className="emblem"><Icon path={tool.icon} size={30} /></span>
        <div>
          <h1 className="display">{tool.name}</h1>
          <p>{tool.description}</p>
        </div>
        <button className="fav-btn" aria-pressed={favourite} aria-label="Favourite" title="Favourite" onClick={() => void call('favourite:toggle', tool.id)}>
          <Icon path={GLYPH.favourite} />
        </button>
      </header>
      <div className="stage">{children}</div>
      <aside className="panel" aria-label="Settings">
        <div className="settings">{settings}</div>
        <div className="action">
          {savesFiles && <SavesTo toolId={tool.id} />}
          <button className="btn primary" disabled={action.disabled} onClick={action.run}>{action.label}</button>
          {action.disabled && action.why && <p className="why">{action.why}</p>}
        </div>
      </aside>
    </div>
  )
}

function SavesTo({ toolId }: { toolId: string }) {
  const settings = useUi((s) => s.app.settings)
  const fallback = useUi((s) => s.info?.defaultOutputDir ?? '')
  const own = settings.toolOutputDirs[toolId]
  const dir = own ?? settings.outputDir ?? fallback
  const change = async (): Promise<void> => {
    const picked = await call('files:pickFolder')
    if (picked) patchSettings({ toolOutputDirs: { ...settings.toolOutputDirs, [toolId]: picked } })
  }
  const reset = (): void => {
    const rest = { ...settings.toolOutputDirs }
    delete rest[toolId]
    patchSettings({ toolOutputDirs: rest })
  }
  return (
    <div className="saves-to">
      <span className="truncate" title={dir}>Saves to {dir.split(/[\\/]/).slice(-2).join('\\')}</span>
      <span>
        {own && <button className="btn quiet small" onClick={reset}>Reset</button>}
        <button className="btn quiet small" onClick={() => void change()}>Change</button>
      </span>
    </div>
  )
}

export async function pickInto(tool: ToolManifest): Promise<void> {
  const picked = await call('files:pick', { extensions: tool.accepts.extensions, multiple: true })
  if (picked?.length) useUi.getState().addToolFiles(tool.id, picked)
}

export function EmptyWell({ tool, title }: { tool: ToolManifest; title: string }) {
  const over = useUi((s) => s.dragging !== null)
  return (
    <div className="well" data-over={over}>
      <span className="figure"><Icon path={tool.icon} size={58} /></span>
      <h2 className="display">{over ? 'Let go to add' : title}</h2>
      <p>Drop files here, or paste with Ctrl+V. Takes {describeAccepted(tool.accepts.extensions, tool.accepts.folders)}.</p>
      <button className="btn" onClick={() => void pickInto(tool)}>Choose files</button>
    </div>
  )
}

export function FileStrip({ tool, files, current, onPick }: { tool: ToolManifest; files: FileInfo[]; current?: string; onPick?: (f: FileInfo) => void }) {
  return (
    <div className="strip">
      {files.map((f) => (
        <div className="item" key={f.path} data-current={f.path === current}>
          <button className="pick" title={f.path} onClick={() => onPick?.(f)}>
            {f.kind === 'image' && SHOWS_DIRECTLY.includes(f.ext) && <img className="thumb" src={f.url} alt="" loading="lazy" decoding="async" />}
            <span className="truncate">{shortenName(f.name, 20)}<small className="mono">{formatBytes(f.size)}</small></span>
          </button>
          <button className="icon-btn" aria-label={`Remove ${f.name}`} title="Remove from the list" onClick={() => useUi.getState().removeToolFile(tool.id, f.path)}>
            <Icon path={GLYPH.close} size={14} />
          </button>
        </div>
      ))}
      <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
    </div>
  )
}

/** Running, failed, stopped and finished states of a job. */
export function JobStage({ job, onReset, again = 'Back to settings', finished, note, children }: { job: JobView; onReset: () => void; again?: string; /** Said when it worked, for tools that make no files. */ finished?: string; note?: string; children?: ReactNode }) {
  if (job.status === 'queued' || job.status === 'running') {
    return (
      <div className="outcome" aria-live="polite">
        <Dial progress={job.progress} status={job.status} size={190} label="Progress" />
        <h2 className="display">{job.status === 'queued' ? 'Waiting for its turn' : shortenName(job.title)}</h2>
        <p>{job.note}</p>
        <button className="btn" onClick={() => void call('jobs:cancel', job.id)}>Cancel</button>
      </div>
    )
  }
  const retry = async (): Promise<void> => {
    const id = await call('jobs:retry', job.id)
    if (id) useUi.getState().setToolJob(job.toolId, id)
  }
  return (
    <div className="outcome" role="status">
      <Dial progress={null} status={job.status} size={96} />
      <h2 className="display">
        {job.status === 'done' ? (job.outputs.length ? `${plural(job.outputs.length, 'file')} ready` : (finished ?? 'Finished')) : job.status === 'failed' ? job.error!.message : 'Stopped'}
      </h2>
      {job.status === 'failed' && job.error!.hint && <p>{job.error!.hint}</p>}
      {job.status === 'cancelled' && <p>{job.outputs.length ? 'The files below were finished first, so they were kept.' : 'Nothing was saved, and your originals are untouched.'}</p>}
      {job.status === 'done' && note && <p>{note}</p>}
      {job.outputs.length > 0 && <Outputs files={job.outputs} />}
      {job.warnings.length > 0 && (
        <div className="warnings">
          {plural(job.warnings.length, 'file')} could not be processed:
          <ul>{job.warnings.map((w, i) => <li key={i}><b>{shortenName(w.file)}</b>: {w.message}</li>)}</ul>
        </div>
      )}
      <div className="row">
        {job.outputs.length > 0 && <OutputActions files={job.outputs} />}
        {job.status !== 'done' && <button className="btn" onClick={() => void retry()}><Icon path={GLYPH.retry} size={16} />Try again</button>}
        {job.status === 'done' && children}
        <button className="btn" onClick={onReset}>{again}</button>
      </div>
      {job.error?.detail && <details className="technical"><summary>Technical details</summary><pre className="selectable">{job.error.detail}</pre></details>}
    </div>
  )
}

function Outputs({ files }: { files: FileInfo[] }) {
  return (
    <ul className="outputs">
      {files.map((f) => (
        <li key={f.path}>
          {f.kind === 'image' && SHOWS_DIRECTLY.includes(f.ext) ? <img className="thumb" src={f.url} alt="" loading="lazy" /> : <span />}
          <span className="truncate" title={f.path}>{shortenName(f.name, 52)}</span>
          <span className="mono dim">{formatBytes(f.size)}</span>
          <button className="icon-btn" aria-label={`Open ${f.name}`} title="Open" onClick={() => void call('files:open', f.path)}><Icon path={GLYPH.open} size={16} /></button>
        </li>
      ))}
    </ul>
  )
}

export function OutputActions({ files }: { files: FileInfo[] }) {
  const [open, setOpen] = useState(false)
  const targets = toolsFor(files)
  const copy = async (): Promise<void> => {
    if (await did('files:copy', files.map((f) => f.path))) useUi.getState().notify(`${files.length === 1 ? 'File' : 'Files'} copied. Paste into a chat or folder.`)
  }
  return (
    <>
      <button className="btn" onClick={() => void call('files:reveal', files[0]!.path)}><Icon path={GLYPH.folder} size={16} />Show in folder</button>
      <button className="btn" onClick={() => void copy()}><Icon path={GLYPH.copy} size={16} />Copy</button>
      {targets.length > 0 && (
        <div className="menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }}>
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon path={GLYPH.send} size={16} />Send to…</button>
          {open && (
            <ul>
              {targets.map((t) => <li key={t.id}><button onClick={() => useUi.getState().openTool(t.id, files)}><Icon path={t.icon} size={18} />{t.name}</button></li>)}
            </ul>
          )}
        </div>
      )}
    </>
  )
}

/** Saved settings for one tool. */
export function Presets({ toolId, options, onLoad }: { toolId: string; options: Record<string, unknown>; onLoad: (o: Record<string, unknown>) => void }) {
  const saved = useUi((s) => s.app.presets[toolId])
  const [name, setName] = useState<string | null>(null)
  const save = (): void => {
    if (name?.trim()) void call('preset:save', { toolId, name: name.trim(), options })
    setName(null)
  }
  return (
    <div className="field">
      <span className="label">My presets</span>
      {(saved ?? []).map((p) => (
        <div className="setting-row" key={p.id}>
          <button className="btn small truncate" onClick={() => onLoad(p.options)}>{p.name}</button>
          <button className="icon-btn" aria-label={`Delete preset ${p.name}`} title="Delete preset" onClick={() => void call('preset:delete', { toolId, id: p.id })}><Icon path={GLYPH.close} size={14} /></button>
        </div>
      ))}
      {name === null ? (
        <div><button className="btn quiet small" onClick={() => setName('')}><Icon path={GLYPH.add} size={14} />Save these settings</button></div>
      ) : (
        <form className="setting-row" onSubmit={(e) => { e.preventDefault(); save() }}>
          <input className="input" autoFocus aria-label="Preset name" placeholder="Preset name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setName(null) } }} />
          <button className="btn small">Save</button>
        </form>
      )}
    </div>
  )
}
