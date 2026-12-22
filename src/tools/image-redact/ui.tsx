import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { plural } from '../../shared/format'
import { Colour, Segmented } from '../../renderer/components/controls'
import { PictureFit, type Fitted } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import type { Cover } from './options'

const NONE: Cover[] = []

export default function Redact() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const [all, setAll] = useState<Record<string, Cover[]>>({})
  const [style, setStyle] = useState<Cover['style']>('solid')
  const [colour, setColour] = useState('#101318')
  const [chosen, setChosen] = useState<number | null>(null)
  const covers = (current && all[current.path]) ?? NONE
  const change = (list: Cover[]): void => { if (current) setAll((a) => ({ ...a, [current.path]: list })) }
  const settle = useQuery<{ of: string; width: number; height: number }>(tool.id, 'sample', current && covers.length && !job ? { path: current.path, covers } : null, 180)
  const mine = settle.data?.of === current?.path
  const count = files.reduce((n, f) => n + (all[f.path]?.length ? 1 : 0), 0)
  const restyle = (patch: Partial<Cover>): void => { if (chosen !== null) change(covers.map((c, i) => (i === chosen ? { ...c, ...patch } : c))) }
  const problem = original.problem ?? settle.error?.message ?? null
  return (
    <ToolFrame
      tool={tool}
      action={{ label: count ? `Cover and save ${plural(count, 'picture')}` : 'Cover and save', disabled: busy || !count || problem !== null, why: !files.length ? 'Add a picture first.' : (problem ?? 'Drag a box over what you want to hide.'), run: () => void start({ covers: files.map((f) => all[f.path] ?? []) }) }}
      settings={
        <>
          <div className="field">
            <span className="label">Cover with</span>
            <Segmented label="Cover with" value={chosen !== null && covers[chosen] ? covers[chosen].style : style} onChange={(s) => { setStyle(s); restyle({ style: s }) }} options={[['solid', 'Solid box'], ['blur', 'Blur'], ['pixels', 'Pixels']]} />
          </div>
          {(chosen !== null && covers[chosen] ? covers[chosen].style : style) === 'solid'
            ? <><Colour label="Box colour" value={colour} onChange={(c) => { setColour(c); restyle({ colour: c }) }} /><p className="aside">A solid box is the safe choice. Nothing underneath it is left in the saved picture.</p></>
            : <p className="verdict" data-tone="bad">Blurred or pixelated words and numbers can sometimes be worked out again. Use a solid box for anything that really has to stay private.</p>}
          <div className="setting-row"><button className="btn small" disabled={chosen === null || !covers[chosen]} onClick={() => { change(covers.filter((_, i) => i !== chosen)); setChosen(null) }}>Remove this box</button><button className="btn small" disabled={!covers.length} onClick={() => { change([]); setChosen(null) }}>Clear all</button></div>
          <p className="aside">Drag on the picture to add a box. Drag a box to move it, or its corner to resize it. Camera details and the hidden thumbnail are left out of the copy too.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a picture to cover up" /> : (
        <>
          {problem ? <div className="outcome"><h2 className="display">{problem}</h2><p>{settle.error?.hint ?? 'It may be damaged, or its extension may not match what is inside.'}</p></div> : (
            <PictureFit key={current.path} url={covers.length && mine && settle.files[0] ? settle.files[0].url : original.url} alt={current.name} size={original.size ?? (mine ? settle.data : null) ?? null}>
              {(f) => <Boxes fit={f} covers={covers} onCovers={change} chosen={chosen} onChoose={setChosen} fresh={{ style, colour }} pending={settle.loading} />}
            </PictureFit>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => { setChosen(null); useUi.getState().pick(tool.id, f.path) }} />
        </>
      )}
    </ToolFrame>
  )
}

interface BoxesProps { fit: Fitted; covers: Cover[]; onCovers: (c: Cover[]) => void; chosen: number | null; onChoose: (i: number | null) => void; fresh: Pick<Cover, 'style' | 'colour'>; /** The picture below does not show the newest boxes yet. */ pending: boolean }

function Boxes({ fit, covers, onCovers, chosen, onChoose, fresh, pending }: BoxesProps) {
  const area = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; y: number; cover: Cover | null; corner: boolean } | null>(null)
  const [draft, setDraft] = useState<Cover | null>(null)
  const at = (e: PointerEvent): [number, number] => { const r = area.current!.getBoundingClientRect(); return [(e.clientX - r.left) / fit.scale, (e.clientY - r.top) / fit.scale] }
  const hold = (n: number, most: number): number => Math.min(most, Math.max(0, n))
  const grab = (e: PointerEvent, i: number, corner: boolean): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = at(e)
    from.current = { x, y, cover: covers[i]!, corner }
    onChoose(i)
  }
  const drag = (e: PointerEvent, i: number): void => {
    const g = from.current
    if (!g?.cover) return
    e.stopPropagation()
    const [x, y] = at(e)
    const [dx, dy] = [x - g.x, y - g.y]
    const c = g.cover
    onCovers(covers.map((o, k) => (k !== i ? o : g.corner ? { ...c, w: Math.max(4, Math.min(fit.width - c.x, c.w + dx)), h: Math.max(4, Math.min(fit.height - c.y, c.h + dy)) } : { ...c, x: hold(c.x + dx, fit.width - c.w), y: hold(c.y + dy, fit.height - c.h) })))
  }
  const drop = (): void => { from.current = null }
  const key = (e: KeyboardEvent, i: number): void => {
    const step = Math.max(1, Math.round((e.ctrlKey ? 1 : 8) / fit.scale))
    const [dx, dy] = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    if (dx || dy) { e.preventDefault(); onCovers(covers.map((c, k) => (k !== i ? c : e.shiftKey ? { ...c, w: Math.max(4, c.w + dx), h: Math.max(4, c.h + dy) } : { ...c, x: hold(c.x + dx, fit.width - c.w), y: hold(c.y + dy, fit.height - c.h) }))) }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onCovers(covers.filter((_, k) => k !== i)); onChoose(null) }
  }
  const place = (c: Cover): React.CSSProperties => ({ left: c.x * fit.scale, top: c.y * fit.scale, width: c.w * fit.scale, height: c.h * fit.scale, ...(c.style === 'solid' ? { background: c.colour } : {}) })
  return (
    <div
      ref={area} className="covers" data-pending={pending} tabIndex={0} role="group" aria-label="Covered areas. Press Enter to add a box in the middle."
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { onCovers([...covers, { ...fresh, x: fit.width * 0.35, y: fit.height * 0.42, w: fit.width * 0.3, h: fit.height * 0.16 }]); onChoose(covers.length) } }}
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = at(e); from.current = { x, y, cover: null, corner: false }; onChoose(null) }}
      onPointerMove={(e) => {
        const g = from.current
        if (!g || g.cover) return
        const [x, y] = [hold(at(e)[0], fit.width), hold(at(e)[1], fit.height)]
        setDraft({ ...fresh, x: Math.min(x, g.x), y: Math.min(y, g.y), w: Math.max(1, Math.abs(x - g.x)), h: Math.max(1, Math.abs(y - g.y)) })
      }}
      onPointerUp={() => { if (draft && draft.w * fit.scale > 5 && draft.h * fit.scale > 5) { onCovers([...covers, draft]); onChoose(covers.length) } setDraft(null); drop() }}
      onPointerCancel={() => { setDraft(null); drop() }}
    >
      {covers.map((c, i) => (
        <div key={i} className="cover-box" data-style={c.style} data-chosen={i === chosen} style={place(c)} tabIndex={0} role="button" aria-label={`Box ${i + 1}. Arrow keys move it, Shift with arrows resizes it, Delete removes it.`} onFocus={() => onChoose(i)} onPointerDown={(e) => grab(e, i, false)} onPointerMove={(e) => drag(e, i)} onPointerUp={drop} onKeyDown={(e) => key(e, i)}>
          {i === chosen && <span className="handle" data-at="se" onPointerDown={(e) => grab(e, i, true)} onPointerMove={(e) => drag(e, i)} onPointerUp={drop} />}
        </div>
      ))}
      {draft && <div className="cover-box" data-style={draft.style} data-chosen="true" style={place(draft)} />}
    </div>
  )
}
