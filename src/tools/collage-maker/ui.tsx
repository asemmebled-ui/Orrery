import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { Check, Colour, Field, NumberField, Segmented, Slider } from '../../renderer/components/controls'
import { useRoom } from '../../renderer/components/PdfPages'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import { arrange, CENTRE, collageOptions, MOST, shown, type CollageOptions, type Shape, type Size, type View } from './layout'
import tool from './manifest'

export default function Collage() {
  const { files, job, busy, start } = useTool(tool)
  const [o, setO] = useState<Omit<CollageOptions, 'views'>>({ layout: 'balanced', shape: 'auto', columns: null, size: 2400, gap: 1.2, margin: 1.2, round: 0, background: '#ffffff', format: 'jpg' })
  const [colour, setColour] = useState('#ffffff')
  const [views, setViews] = useState<Record<string, View>>({})
  const [sizes, setSizes] = useState<Record<string, Size | 'bad'>>({})
  const picked = useUi((s) => s.picked[tool.id])
  const chosen = files.find((f) => f.path === picked) ?? null
  const set = (patch: Partial<CollageOptions>): void => setO((x) => ({ ...x, ...patch }))
  const view = (chosen && views[chosen.path]) ?? CENTRE
  const look = (patch: Partial<View>): void => { if (chosen) setViews((v) => ({ ...v, [chosen.path]: { ...(v[chosen.path] ?? CENTRE), ...patch } })) }
  const bad = files.find((f) => sizes[f.path] === 'bad')
  const why = files.length < 2 ? 'Add at least two pictures.' : files.length > MOST ? `A collage can hold ${MOST} pictures. Take some out.` : bad ? `${bad.name} could not be read. Take it out.` : undefined
  const swap = (a: number, b: number): void => useUi.setState((s) => {
    const list = [...(s.toolFiles[tool.id] ?? [])]
    if (!list[a] || !list[b]) return s
    ;[list[a], list[b]] = [list[b], list[a]]
    return { toolFiles: { ...s.toolFiles, [tool.id]: list } }
  })
  return (
    <ToolFrame
      tool={tool}
      action={{ label: 'Save the collage', disabled: busy || why !== undefined, why, run: () => void start({ ...o, views: files.map((f) => views[f.path] ?? CENTRE) }) }}
      settings={
        <>
          <Field label="Layout">{(id) => <select id={id} className="input" value={o.layout} onChange={(e) => set({ layout: e.target.value as CollageOptions['layout'] })}><option value="balanced">Balanced rows</option><option value="grid">Even grid</option><option value="feature">One large picture</option><option value="row">Side by side</option><option value="column">Stacked</option></select>}</Field>
          <Field label="Shape" hint={o.shape === 'auto' && ['balanced', 'row', 'column'].includes(o.layout) ? 'Nothing is cropped.' : undefined}>
            {(id) => <select id={id} className="input" value={o.shape} onChange={(e) => set({ shape: e.target.value as Shape })}><option value="auto">Whatever fits the pictures</option><option value="square">Square</option><option value="4:3">4:3, wide</option><option value="16:9">16:9, screen</option><option value="3:4">3:4, tall</option><option value="4:5">4:5, tall post</option><option value="9:16">9:16, phone</option></select>}
          </Field>
          {o.layout === 'grid' && <NumberField label="Columns" min={1} max={12} placeholder="Automatic" value={o.columns} onChange={(columns) => set({ columns })} />}
          {chosen && (
            <div className="group">
              <Slider label="Zoom into this picture" unit="×" decimals={1} min={1} max={5} step={0.1} value={view.zoom} onChange={(zoom) => look({ zoom })} onReset={() => look({ zoom: 1 })} />
              <Slider label="Left or right" min={0} max={100} value={Math.round(view.x * 100)} onChange={(v) => look({ x: v / 100 })} onReset={() => look({ x: 0.5 })} />
              <Slider label="Up or down" min={0} max={100} value={Math.round(view.y * 100)} onChange={(v) => look({ y: v / 100 })} onReset={() => look({ y: 0.5 })} />
            </div>
          )}
          <Slider label="Gap" unit="%" decimals={1} min={0} max={10} step={0.2} value={o.gap} onChange={(gap) => set({ gap })} onReset={() => set({ gap: 1.2 })} />
          <Slider label="Border" unit="%" decimals={1} min={0} max={15} step={0.2} value={o.margin} onChange={(margin) => set({ margin })} onReset={() => set({ margin: 1.2 })} />
          <Slider label="Round corners" unit="%" decimals={1} min={0} max={20} step={0.5} value={o.round} onChange={(round) => set({ round })} onReset={() => set({ round: 0 })} />
          <Colour label="Background" value={colour} onChange={(c) => { setColour(c); set({ background: c }) }} />
          <Check checked={o.background === null} onChange={(on) => set({ background: on ? null : colour, format: on && o.format === 'jpg' ? 'png' : o.format })}>Clear background</Check>
          <NumberField label="Longer side" unit="px" min={200} max={12000} value={o.size} onChange={(v) => { if (v) set({ size: v }) }} />
          <Segmented label="Save as" value={o.format} onChange={(format) => set({ format, background: format === 'jpg' ? (o.background ?? colour) : o.background })} options={[['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']]} />
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const got = collageOptions.omit({ views: true }).safeParse(v); if (got.success) { setO(got.data); if (got.data.background) setColour(got.data.background) } }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add pictures for a collage" /> : (
        <>
          <Board files={files} o={o} views={views} sizes={sizes} chosen={chosen?.path ?? null} onSize={(p, s) => setSizes((all) => ({ ...all, [p]: s }))} onSwap={swap} />
          <FileStrip tool={tool} files={files} current={chosen?.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}

interface BoardProps { files: FileInfo[]; o: Omit<CollageOptions, 'views'>; views: Record<string, View>; sizes: Record<string, Size | 'bad'>; chosen: string | null; onSize: (path: string, s: Size | 'bad') => void; onSwap: (a: number, b: number) => void }

function Board({ files, o, views, sizes, chosen, onSize, onSwap }: BoardProps) {
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const hold = useRef<{ path: string; x: number; y: number; over: number | null; moved: boolean } | null>(null)
  const [drag, setDrag] = useState<{ path: string; dx: number; dy: number; over: number | null } | null>(null)
  const real = files.map((f) => { const s = sizes[f.path]; return s && s !== 'bad' ? s : { width: 4, height: 3 } })
  const plan = arrange(real, o)
  const k = space.width ? Math.min(space.width / plan.width, space.height / plan.height) : 0
  const move = (e: PointerEvent): void => {
    const h = hold.current
    if (!h) return
    const [dx, dy] = [e.clientX - h.x, e.clientY - h.y]
    if (!h.moved && Math.hypot(dx, dy) < 6) return
    h.moved = true
    const under = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest<HTMLElement>('.collage [data-cell]')).find((x) => x && x.dataset['path'] !== h.path)
    h.over = under ? Number(under.dataset['cell']) : null
    setDrag({ path: h.path, dx, dy, over: h.over })
  }
  const drop = (i: number): void => { const h = hold.current; if (h?.moved && h.over !== null) onSwap(i, h.over); hold.current = null; setDrag(null) }
  const key = (e: KeyboardEvent, i: number): void => {
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0
    if (by && e.ctrlKey) { e.preventDefault(); onSwap(i, i + by) }
  }
  return (
    <div className="page-fit" ref={room}>
      <div className="collage" style={{ width: plan.width * k, height: plan.height * k, background: o.background ?? undefined }} data-clear={o.background === null} aria-label={`Collage, ${plan.width} by ${plan.height} pixels`} role="group">
        {files.map((f, i) => {
          const c = plan.cells[i]!
          const lifted = drag?.path === f.path
          return (
            <button
              key={f.path} data-cell={i} data-path={f.path} data-lifted={lifted} data-target={drag?.over === i} aria-pressed={chosen === f.path}
              aria-label={`${f.name}, place ${i + 1} of ${files.length}. Ctrl with an arrow swaps it with its neighbour.`} title="Drag onto another picture to swap them"
              style={{ left: c.x * k, top: c.y * k, width: c.w * k, height: c.h * k, borderRadius: Math.min(plan.radius, c.w / 2, c.h / 2) * k, transform: lifted ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
              onKeyDown={(e) => key(e, i)} onClick={() => useUi.getState().pick(tool.id, f.path)}
              onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); hold.current = { path: f.path, x: e.clientX, y: e.clientY, over: null, moved: false } }}
              onPointerMove={move} onPointerUp={() => drop(i)} onPointerCancel={() => { hold.current = null; setDrag(null) }}
            >
              <Piece file={f} known={sizes[f.path]} cell={{ width: c.w, height: c.h }} view={views[f.path] ?? CENTRE} k={k} onSize={onSize} />
            </button>
          )
        })}
      </div>
      <span className="collage-size mono">{plan.width} × {plan.height}</span>
    </div>
  )
}

function Piece({ file, known, cell, view, k, onSize }: { file: FileInfo; known: Size | 'bad' | undefined; cell: Size; view: View; k: number; onSize: BoardProps['onSize'] }) {
  const { url, problem } = usePreview(tool.id, file)
  if (problem || known === 'bad') return <span className="spoilt">Cannot be read</span>
  const size = known ?? { width: 4, height: 3 }
  const part = shown(size, cell, view)
  const scale = (cell.width / part.w) * k
  return url && <img src={url} alt="" draggable={false} decoding="async" onError={() => onSize(file.path, 'bad')} onLoad={(e) => onSize(file.path, { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} style={{ left: -part.x * scale, top: -part.y * scale, width: size.width * scale, height: size.height * scale }} />
}
