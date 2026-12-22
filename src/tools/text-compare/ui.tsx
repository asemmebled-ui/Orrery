import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { plural } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { Check, Segmented } from '../../renderer/components/controls'
import { TextPane } from '../../renderer/components/Text'
import { JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useDraft, useTextFiles } from '../../renderer/lib/drafts'
import { useUi } from '../../renderer/lib/store'
import { compare, folded, patch, type Piece, type Row } from './diff'
import tool from './manifest'

export default function Compare() {
  const { job, start } = useTool(tool)
  const [a, setA] = useDraft('compare:a', '')
  const [b, setB] = useDraft('compare:b', '')
  const [names, setNames] = useDraft<[string, string]>('compare:names', NAMES)
  const [view, setView] = useDraft<'side' | 'inline'>('compare:view', 'side')
  const [editing, setEditing] = useDraft('compare:editing', true)
  const [c, setC] = useState({ spaces: false, capitals: false })
  const [all, setAll] = useState(false)
  // The first file goes to the first empty side.
  const take = useCallback((text: string, f: FileInfo) => {
    let first = false
    setA((old) => { first = old === ''; return first ? text : old })
    if (!first) { setB(text); setEditing(false) }
    setNames((n) => (first ? [f.name, n[1]] : [n[0], f.name]))
  }, [setA, setB, setNames, setEditing])
  useTextFiles(tool, take)
  const [da, db] = [useDeferredValue(a), useDeferredValue(b)]
  const rows = useMemo(() => (da || db ? compare(da, db, c) : []), [da, db, c])
  const changed = rows?.filter((r) => r.kind !== 'same').length ?? 0
  const shown = useMemo(() => (rows ? (all ? rows : folded(rows)) : []), [rows, all])
  const both = a !== '' && b !== ''

  return (
    <ToolFrame
      tool={tool}
      action={{ label: 'Save the differences', disabled: !changed || job?.status === 'running', why: !a && !b ? 'Paste two texts, or drop two files.' : rows && !changed ? 'There is no difference to save.' : undefined, run: () => void start({ name: `${names[0]} to ${names[1]}`, ext: 'patch', text: patch(a, b, names) }, []) }}
      settings={
        <>
          <div className="field"><span className="label">Show</span><Segmented label="Show" value={view} onChange={setView} options={[['side', 'Side by side'], ['inline', 'In one column']]} /></div>
          <Check checked={c.spaces} onChange={(spaces) => setC((x) => ({ ...x, spaces }))}>Ignore spaces</Check>
          <Check checked={c.capitals} onChange={(capitals) => setC((x) => ({ ...x, capitals }))}>Ignore capitals</Check>
          <Check checked={all} onChange={setAll}>Show every line</Check>
          <dl className="facts">
            <div><dt>Changed</dt><dd className="mono">{rows?.filter((r) => r.kind === 'changed').length ?? ''}</dd></div>
            <div><dt>Only in the first</dt><dd className="mono">{rows?.filter((r) => r.kind === 'removed').length ?? ''}</dd></div>
            <div><dt>Only in the second</dt><dd className="mono">{rows?.filter((r) => r.kind === 'added').length ?? ''}</dd></div>
          </dl>
          <div className="chips"><button className="btn small" onClick={() => void pickInto(tool)}>Open files</button><button className="btn small" disabled={!both} onClick={() => { setA(b); setB(a); setNames([names[1], names[0]]) }}>Swap sides</button><button className="btn small" disabled={!a && !b} onClick={() => { setA(''); setB(''); setNames(NAMES); setEditing(true) }}>Start again</button></div>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} again="Back" /> : (
        <>
          <div className="tabs-line"><Segmented label="Work on" value={editing ? 'edit' : 'see'} onChange={(v) => setEditing(v === 'edit')} options={[['edit', 'The texts'], ['see', 'The differences']]} />{rows && (a || b) && <span className="dim">{changed ? `${plural(changed, 'line')} ${changed === 1 ? 'differs' : 'differ'}` : 'They are the same'}</span>}</div>
          {editing ? (
            <div className="panes"><TextPane label={names[0]} value={a} onChange={setA} placeholder="Paste the first text here" autoFocus /><TextPane label={names[1]} value={b} onChange={setB} placeholder="Paste the second text here" /></div>
          ) : !rows ? <div className="outcome"><h2 className="display">These are too different to compare line by line</h2><p>Try smaller parts of them.</p></div> : (
            <div className="diff mono" data-view={view}>
              {shown.map((r, i) => ('gap' in r ? <button key={i} className="gap" onClick={() => setAll(true)}>{plural(r.gap, 'line')} the same</button> : view === 'side' ? <Side key={i} r={r} /> : <Inline key={i} r={r} />))}
              {!rows.length && <p className="aside">There is nothing to compare yet.</p>}
            </div>
          )}
        </>
      )}
    </ToolFrame>
  )
}
const NAMES: [string, string] = ['First', 'Second']
const Words = ({ p }: { p: Piece[] }) => <span className="words">{p.map((x, i) => (x.changed ? <mark key={i}>{x.text}</mark> : x.text))}</span>
const Side = ({ r }: { r: Row }) => <div className="pairing" data-kind={r.kind}><i>{r.left}</i><div data-empty={r.left === null}><Words p={r.a} /></div><i>{r.right}</i><div data-empty={r.right === null}><Words p={r.b} /></div></div>
const Inline = ({ r }: { r: Row }) => (
  <>
    {r.left !== null && r.kind !== 'same' && <div className="single" data-kind="removed"><i>{r.left}</i><b>−</b><Words p={r.a} /></div>}
    {r.right !== null && <div className="single" data-kind={r.kind === 'same' ? 'same' : 'added'}><i>{r.right}</i><b>{r.kind === 'same' ? '' : '+'}</b><Words p={r.b} /></div>}
  </>
)
