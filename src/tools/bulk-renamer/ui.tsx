import { useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Field, NumberField, Segmented } from '../../renderer/components/controls'
import { UndoList } from '../../renderer/components/Folders'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, JobStage, pickInto, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { finder, PARTS, PLAIN, rename, rulesSchema, type Item, type Rules } from './rules'

const SHOWN = 600
export default function Renamer() {
  const { files, job, busy, start } = useTool(tool)
  const [r, setR] = useState<Rules>(PLAIN)
  const set = (patch: Partial<Rules>): void => setR((x) => ({ ...x, ...patch }))
  const got = useQuery<Item[]>(tool.id, 'look', files.length && !job ? { paths: files.map((f) => f.path) } : null)
  const items = got.loading ? [] : (got.data ?? [])
  const found = finder(r)
  const plan = typeof found === 'string' ? [] : rename(items, r)
  const changed = plan.filter((p) => p.from !== p.to)
  const bad = plan.filter((p) => p.problem)
  const done = job?.data as { count?: number; undone?: boolean; back?: number; gone?: number; id?: string } | null
  const clear = (): void => { useUi.getState().setToolJob(tool.id, null); useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [] } })) }
  const undo = (id: string): void => void start({ undo: id }, [])

  return (
    <ToolFrame
      tool={tool} savesFiles={false}
      action={{
        label: changed.length ? `Rename ${plural(changed.length, 'file')}` : 'Rename', disabled: busy || job !== undefined || !changed.length || bad.length > 0,
        why: !files.length ? 'Add files first.' : typeof found === 'string' ? 'The pattern is not valid.' : bad.length ? `${plural(bad.length, 'name')} cannot be used. They are marked in the list.` : items.length && !changed.length ? 'Nothing changes yet.' : undefined,
        run: () => void start({ names: changed.map((c) => ({ path: c.path, to: c.to })) })
      }}
      settings={
        <>
          <Field label="Find">{(id) => <input id={id} className="input" spellCheck={false} value={r.find} aria-invalid={typeof found === 'string'} onChange={(e) => set({ find: e.target.value })} />}</Field>
          <Field label="Replace with" hint={typeof found === 'string' ? found : undefined}>{(id) => <input id={id} className="input" spellCheck={false} placeholder="Nothing" value={r.replace} onChange={(e) => set({ replace: e.target.value })} />}</Field>
          <div className="pair-checks">
            <Check checked={r.matchCase} onChange={(matchCase) => set({ matchCase })}>Match capitals</Check>
            <Check checked={r.pattern} onChange={(pattern) => set({ pattern })}>Regular expression</Check>
          </div>
          <Field label="New name">{(id) => <input id={id} className="input mono" spellCheck={false} value={r.template} onChange={(e) => set({ template: e.target.value })} />}</Field>
          <div className="chips">{PARTS.map(([part, about]) => <button key={part} className="btn small mono" title={about} onClick={() => set({ template: r.template + part })}>{part}</button>)}</div>
          {r.template.includes('{n}') && (
            <div className="trio">
              <NumberField label="Start at" min={0} max={999999} value={r.start} onChange={(v) => set({ start: v ?? 0 })} />
              <NumberField label="Step" max={1000} value={r.step} onChange={(v) => set({ step: v ?? 1 })} />
              <NumberField label="Digits" max={8} value={r.digits} onChange={(v) => set({ digits: v ?? 1 })} />
            </div>
          )}
          <Field label="Order">{(id) => <select id={id} className="input" value={r.sort} onChange={(e) => set({ sort: e.target.value as Rules['sort'] })}><option value="list">As added</option><option value="name">By name</option><option value="date">By date</option></select>}</Field>
          <div className="field">
            <span className="label">Capitals</span>
            <Segmented label="Capitals" value={r.capitals} onChange={(capitals) => set({ capitals })} options={[['keep', 'Keep'], ['lower', 'lower'], ['upper', 'UPPER'], ['title', 'Title']]} />
          </div>
          <Check checked={r.lowerExt} onChange={(lowerExt) => set({ lowerExt })}>Small letters in .JPG and the like</Check>
          <UndoList toolId={tool.id} onUndo={undo} after={job?.status === 'done' ? job.id : ''} />
          <Presets toolId={tool.id} options={r} onLoad={(o) => { const p = rulesSchema.safeParse(o); if (p.success) setR(p.data) }} />
        </>
      }
    >
      {job ? (
        <JobStage job={job} again="Rename more" onReset={job.status === 'done' ? clear : () => useUi.getState().setToolJob(tool.id, null)}
          finished={done?.undone ? `${plural(done.back ?? 0, 'name')} put back` : `${plural(done?.count ?? 0, 'file')} renamed`} note={done?.gone ? `${plural(done.gone, 'file')} had already been moved or deleted.` : undefined}>
          {done?.id && <button className="btn" onClick={() => undo(done.id!)}>Undo</button>}
        </JobStage>
      ) : !files.length ? <EmptyWell tool={tool} title="Add files to rename" /> : (
        <>
          <div className="rename-list" role="table" aria-label="Names before and after">
            <div role="row" className="head"><span role="columnheader">Now</span><span role="columnheader">After</span></div>
            {plan.slice(0, SHOWN).map((p) => (
              <div role="row" key={p.path} data-bad={p.problem !== null} data-same={p.from === p.to}>
                <span role="cell" className="truncate" title={p.path}>{p.from}</span>
                <span role="cell" className="truncate" title={p.to}>{p.to}{p.problem && <small>{p.problem}</small>}</span>
              </div>
            ))}
            {plan.length > SHOWN && <p className="aside">and {(plan.length - SHOWN).toLocaleString()} more</p>}
          </div>
          <div className="strip"><button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button><button className="btn small" onClick={clear}>Clear the list</button><span className="dim">{plural(files.length, 'file')}. Names change where the files are.</span></div>
        </>
      )}
    </ToolFrame>
  )
}
