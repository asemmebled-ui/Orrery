import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Check, Field, Segmented } from '../../renderer/components/controls'
import { pickFolder } from '../../renderer/components/Folders'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { badForZip, isArchive, type Contents } from './options'

export default function Archives() {
  const { files, job, busy, start } = useTool(tool)
  const [chosen, setChosen] = useState<{ for: string; make: 'pack' | 'open' } | null>(null)
  const [o, setO] = useState({ format: 'zip' as 'zip' | '7z', level: 'normal' as 'fast' | 'normal' | 'small', hideNames: true, name: '' })
  const set = (patch: Partial<typeof o>): void => setO((x) => ({ ...x, ...patch }))
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [see, setSee] = useState(false)
  const id = files.map((f) => f.path).join('|')
  const could = files.length > 0 && files.every((f) => f.kind !== 'folder' && isArchive(f.name))
  const make = chosen?.for === id ? chosen.make : could ? 'open' : 'pack'
  const only = make === 'open' && files.length === 1 ? files[0] : undefined
  const look = useQuery<Contents>(tool.id, 'look', only && !job ? { path: only.path, password } : null, password ? 350 : 0)
  const c = !look.loading ? look.data : undefined
  const blocked = c?.entries.filter((e) => e.blocked) ?? []
  const odd = make === 'pack' && badForZip(o.format, password)
  const mismatch = make === 'pack' && password !== '' && password !== again
  const { removeToolFile, setToolJob } = useUi.getState()

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: make === 'open' ? (files.length > 1 ? `Unpack ${plural(files.length, 'archive')}` : 'Unpack') : files.length ? `Pack ${plural(files.length, 'item')}` : 'Pack', disabled: !files.length || busy || mismatch || odd || (make === 'open' && Boolean(c?.locked && !password)),
        why: !files.length ? 'Add files or an archive first.' : odd ? 'ZIP passwords can only use plain English characters. 7z takes any.' : mismatch ? 'The two passwords are not the same.' : make === 'open' && c?.locked && !password ? 'This archive needs its password.' : undefined,
        run: () => void start(make === 'open' ? { make, password } : { make, ...o, password })
      }}
      settings={
        <>
          {could && <div className="field"><span className="label">Do this</span><Segmented label="Do this" value={make} onChange={(v) => setChosen({ for: id, make: v })} options={[['open', 'Unpack'], ['pack', 'Pack']]} /></div>}
          {make === 'pack' && (
            <>
              <div className="field">
                <span className="label">Kind</span>
                <Segmented label="Kind" value={o.format} onChange={(format) => set({ format })} options={[['zip', 'ZIP'], ['7z', '7z']]} />
                <small className="dim">{o.format === 'zip' ? 'Opens on any computer without extra programs.' : 'Usually smaller. The other person needs 7-Zip or something like it.'}</small>
              </div>
              <Field label="Size or speed">{(i) => <select id={i} className="input" value={o.level} onChange={(e) => set({ level: e.target.value as typeof o.level })}><option value="fast">Fast</option><option value="normal">Balanced</option><option value="small">Smallest, and slow</option></select>}</Field>
              <Field label="Name">{(i) => <input id={i} className="input" maxLength={150} placeholder="Chosen for you" value={o.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
            </>
          )}
          <Field label={make === 'open' ? 'Password' : 'Password, if you want one'} hint={make === 'pack' && password ? (o.format === 'zip' ? 'Locked with AES-256. File names stay visible, and Windows itself cannot open it. 7-Zip and Orrery can.' : 'Locked with AES-256. If you lose the password, nobody can open it.') : undefined}>
            {(i) => <input id={i} className="input" type={see ? 'text' : 'password'} autoComplete="off" maxLength={120} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {make === 'pack' && password && <Field label="Type it again">{(i) => <input id={i} className="input" type={see ? 'text' : 'password'} autoComplete="off" maxLength={120} value={again} aria-invalid={mismatch && again !== ''} onChange={(e) => setAgain(e.target.value)} />}</Field>}
          {password && <Check checked={see} onChange={setSee}>Show password</Check>}
          {make === 'pack' && password && o.format === '7z' && <Check checked={o.hideNames} onChange={(hideNames) => set({ hideNames })}>Hide the file names too</Check>}
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add files to pack, or an archive to open" /> : (
        <>
          {only ? (
            look.error ? <div className="outcome"><h2 className="display">{look.error.message}</h2><p>{look.error.hint}</p></div> : c?.sealed ? <div className="outcome"><h2 className="display">Even the names are locked</h2><p>Type the password to see what is inside.</p></div> : (
              <>
                {blocked.length > 0 && <div className="needs" role="alert"><span><b>{plural(blocked.length, 'entry', 'entries')} will not be unpacked.</b> They try to write outside the folder or are links. Be careful with where this came from.</span></div>}
                <div className="rename-list entries" role="table" aria-label="In the archive">
                  <div role="row" className="head"><span role="columnheader">Name</span><span role="columnheader">Size</span></div>
                  {(c?.entries ?? []).filter((e) => !e.folder || e.blocked).map((e, i) => <div role="row" key={i} data-bad={e.blocked !== null}><span role="cell" className="truncate" title={e.path}>{e.path}{e.blocked && <small>{e.blocked}</small>}</span><span role="cell" className="mono">{formatBytes(e.size)}</span></div>)}
                  {c && c.more > 0 && <div role="row"><span role="cell" className="dim">and {c.more.toLocaleString()} more</span></div>}
                </div>
                <dl className="ledger">
                  <div><dt>Files</dt><dd className="mono">{c ? c.files.toLocaleString() : ''}</dd></div>
                  <div><dt>Packed</dt><dd className="mono">{c ? formatBytes(c.packed) : ''}</dd></div>
                  <div><dt>Unpacked</dt><dd className="mono">{c ? formatBytes(c.size) : ''}</dd></div>
                  <div><dt>Password</dt><dd>{c ? (c.locked ? 'Needed' : 'None') : ''}</dd></div>
                </dl>
              </>
            )
          ) : (
            <div className="rename-list entries" role="table" aria-label="Files to pack">
              {files.map((f) => <div role="row" key={f.path}><span role="cell" className="truncate" title={f.path}><Icon path={f.kind === 'folder' ? GLYPH.folder : GLYPH.open} size={15} /> {f.name}</span><span role="cell" className="row-end"><span className="mono">{f.kind === 'folder' ? 'Folder' : formatBytes(f.size)}</span><button className="icon-btn" aria-label={`Remove ${f.name}`} title="Remove from the list" onClick={() => removeToolFile(tool.id, f.path)}><Icon path={GLYPH.close} size={14} /></button></span></div>)}
            </div>
          )}
          <div className="strip"><button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add files</button><button className="btn small" onClick={() => void pickFolder(tool)}><Icon path={GLYPH.add} size={14} />Add a folder</button>{only && <button className="btn small" onClick={() => removeToolFile(tool.id, only.path)}>Close this archive</button>}</div>
        </>
      )}
    </ToolFrame>
  )
}
