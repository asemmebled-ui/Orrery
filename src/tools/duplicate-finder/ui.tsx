import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Field } from '../../renderer/components/controls'
import { FolderStrip, FolderWell } from '../../renderer/components/Folders'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { keeper, type Findings, type Group, type Keep } from './types'

const PAGE = 60
export default function Duplicates() {
  const { files, job, busy, start } = useTool(tool)
  const [least, setLeast] = useState(1_000_000)
  const [keep, setKeep] = useState<Keep>('oldest')
  /** Choices made by hand, by the group's fingerprint. */
  const [marks, setMarks] = useState<Record<string, string[]>>({})
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const [working, setWorking] = useState(false)
  const found = job?.status === 'done' ? (job.data as Findings) : null
  const groups = (found?.groups ?? []).map((g): Group => ({ ...g, files: g.files.filter((f) => !gone.has(f.path)) })).filter((g) => g.files.length > 1)
  const marked = (g: Group): string[] => { const k = keeper(g, keep); return (marks[g.hash] ?? g.files.map((f) => f.path).filter((p) => p !== k)).filter((p) => g.files.some((f) => f.path === p)) }
  const doomed = groups.flatMap((g) => marked(g).map((path) => ({ path, size: g.size, hash: g.hash, keep: g.files.find((f) => !marked(g).includes(f.path))?.path })))
  const freed = doomed.reduce((n, d) => n + d.size, 0)
  const spare = groups.reduce((n, g) => n + g.size * (g.files.length - 1), 0)
  const toggle = (g: Group, path: string): void => {
    const now = marked(g)
    const next = now.includes(path) ? now.filter((p) => p !== path) : [...now, path]
    // One copy always stays.
    if (next.length >= g.files.length) return useUi.getState().notify('One copy has to stay. Unmark another one first.', 'error')
    setMarks((m) => ({ ...m, [g.hash]: next }))
  }
  const bin = async (): Promise<void> => {
    setWorking(true)
    try {
      const checked = await call('tool:query', { toolId: tool.id, name: 'still', input: { pairs: doomed.filter((d) => d.keep) }, key: `${tool.id}:still` })
      const safe = checked?.state === 'ok' ? (checked.data as string[]) : []
      if (!safe.length) return useUi.getState().notify('These files have changed since they were compared, so nothing was removed. Look again.', 'error')
      if (safe.length < doomed.length) useUi.getState().notify(`${plural(doomed.length - safe.length, 'file')} changed since the search and will be left alone.`)
      const went = await call('files:trash', { paths: safe, why: `An identical copy of each stays. This frees ${formatBytes(doomed.filter((d) => safe.includes(d.path)).reduce((n, d) => n + d.size, 0))} once the Recycle Bin is emptied.` })
      if (went?.length) { setGone((g) => new Set([...g, ...went])); useUi.getState().notify(`${plural(went.length, 'file')} moved to the Recycle Bin.`) }
    } finally { setWorking(false) }
  }
  const again = (): void => { setMarks({}); setGone(new Set()); setShown(PAGE); useUi.getState().setToolJob(tool.id, null) }

  return (
    <ToolFrame
      tool={tool} savesFiles={false}
      action={found ? { label: doomed.length ? `Move ${plural(doomed.length, 'file')} to the Recycle Bin` : 'Move to the Recycle Bin', disabled: !doomed.length || working, why: groups.length ? 'Mark the copies you do not need.' : undefined, run: () => void bin() } : { label: 'Look for duplicates', disabled: !files.length || busy, why: files.length ? undefined : 'Choose a folder first.', run: () => { setMarks({}); setGone(new Set()); void start({ least }) } }}
      settings={
        <>
          {!found && (
            <Field label="Ignore files smaller than" hint="Small files take little space, and programs often need their copies.">
              {(id) => <select id={id} className="input" value={least} onChange={(e) => setLeast(Number(e.target.value))}><option value={1}>Nothing, look at every file</option><option value={100_000}>100 KB</option><option value={1_000_000}>1 MB</option><option value={10_000_000}>10 MB</option><option value={100_000_000}>100 MB</option></select>}
            </Field>
          )}
          {found && (
            <>
              <Field label="In every group, keep" hint="Changing this starts the marks again.">
                {(id) => <select id={id} className="input" value={keep} onChange={(e) => { setKeep(e.target.value as Keep); setMarks({}) }}><option value="oldest">The oldest copy</option><option value="newest">The newest copy</option><option value="shortest">The one with the shortest path</option></select>}
              </Field>
              <dl className="facts">
                <div><dt>Files looked at</dt><dd className="mono">{found.looked.toLocaleString()}</dd></div>
                <div><dt>Taken by copies</dt><dd className="mono">{formatBytes(spare)}</dd></div>
                <div><dt>Marked</dt><dd className="mono">{formatBytes(freed)}</dd></div>
              </dl>
              {found.away > 0 && <p className="aside">{plural(found.away, 'file')} kept only in the cloud {found.away === 1 ? 'was' : 'were'} skipped, so nothing had to be downloaded.</p>}
              {found.closed > 0 && <p className="aside">Windows kept {plural(found.closed, 'folder')} closed.</p>}
              {found.more > 0 && <p className="aside">There are {found.more.toLocaleString()} more groups, all smaller. Look again after this.</p>}
              <div><button className="btn small" onClick={again}>Search again</button></div>
            </>
          )}
          {!found && <p className="aside">Files are compared byte by byte, not by name. Nothing is removed until you mark it and confirm.</p>}
        </>
      }
    >
      {job && !found ? <JobStage job={job} onReset={again} again="Back" /> : found ? (
        groups.length ? (
          <div className="dupes">
            {groups.slice(0, shown).map((g) => (
              <section key={g.hash} aria-label={`${g.files.length} copies`}>
                <header><b className="mono">{formatBytes(g.size)}</b><span>{g.files.length} copies of {keeper(g, keep).split('\\').at(-1)}</span></header>
                <ul>
                  {[...g.files].sort((a, b) => Number(b.path === keeper(g, keep)) - Number(a.path === keeper(g, keep))).map((f) => {
                    const off = marked(g).includes(f.path)
                    return (
                      <li key={f.path} data-off={off}>
                        <label className="check"><input type="checkbox" checked={off} onChange={() => toggle(g, f.path)} /><span className="truncate" title={f.path}>{f.path}</span></label>
                        <span className="mono dim">{new Date(f.at).toLocaleDateString()}</span>
                        <span className="dim">{off ? 'Goes' : 'Stays'}</span>
                        <button className="icon-btn" aria-label={`Show ${f.path} in its folder`} title="Show in folder" onClick={() => void call('files:show', f.path)}><Icon path={GLYPH.folder} size={16} /></button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
            {groups.length > shown && <button className="btn" onClick={() => setShown((n) => n + PAGE)}>Show more of {groups.length.toLocaleString()} groups</button>}
          </div>
        ) : <div className="outcome"><h2 className="display">{gone.size ? 'All done' : 'No duplicates here'}</h2><p>{gone.size ? `${plural(gone.size, 'file')} went to the Recycle Bin. You can still put them back from there.` : `${found.looked.toLocaleString()} files were looked at, and none is a copy of another.`}</p></div>
      ) : !files.length ? <FolderWell tool={tool} title="Choose folders to search" text="Drop one or more folders here, such as Downloads or an old backup." /> : (
        <><div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">{plural(files.length, 'folder')} ready to search</h2><p>Folders inside them are searched too.</p></div><FolderStrip tool={tool} folders={files} /></>
      )}
    </ToolFrame>
  )
}
