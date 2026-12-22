import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { plural } from '../../shared/format'
import { Segmented, Slider } from '../../renderer/components/controls'
import { useRoom } from '../../renderer/components/PdfPages'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import { applyLook, curveTable, lookSchema, LOOKS, PLAIN, type Channel, type Look, type Point } from './look'
import tool from './manifest'

export default function Adjust() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const preview = usePreview(tool.id, current)
  const [look, setLook] = useState<Look>(PLAIN)
  const [tab, setTab] = useState<'light' | 'curves'>('light')
  const [before, setBefore] = useState(false)
  const [broken, setBroken] = useState<string | null>(null)
  const [bars, setBars] = useState<number[]>([])
  const set = (patch: Partial<Look>): void => setLook((l) => ({ ...l, ...patch }))
  const plain = JSON.stringify(look) === JSON.stringify(PLAIN)
  const problem = preview.problem ?? (broken && broken === preview.url ? 'This picture could not be read.' : null)
  const part = (key: 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'vignette', label: string): React.ReactNode => <Slider label={label} min={-100} max={100} value={look[key]} onChange={(v) => set({ [key]: v })} onReset={() => set({ [key]: 0 })} />
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Save ${plural(files.length, 'picture')}` : 'Save', disabled: busy || !files.length || plain || (files.length === 1 && problem !== null), why: !files.length ? 'Add a picture first.' : (problem ?? 'Pick a look or move a slider first.'), run: () => void start(look) }}
      settings={
        <>
          <div className="looks" role="group" aria-label="Looks">{LOOKS.map(([name, patch]) => { const full = { ...PLAIN, ...patch }; return <button key={name} className="btn small" aria-pressed={JSON.stringify(full) === JSON.stringify(look)} onClick={() => setLook(full)}>{name}</button> })}</div>
          <Segmented label="Adjust" value={tab} onChange={setTab} options={[['light', 'Light and colour'], ['curves', 'Curves']]} />
          {tab === 'light' ? (
            <>
              {part('brightness', 'Brightness')}{part('contrast', 'Contrast')}{part('saturation', 'Saturation')}{part('warmth', 'Warmth')}
              <Slider label="Sharpen" min={0} max={100} value={look.sharpen} onChange={(sharpen) => set({ sharpen })} onReset={() => set({ sharpen: 0 })} />
              <Slider label="Fade" min={0} max={100} value={look.fade} onChange={(fade) => set({ fade })} onReset={() => set({ fade: 0 })} />
              <Slider label="Sepia" min={0} max={100} value={look.sepia} onChange={(sepia) => set({ sepia })} onReset={() => set({ sepia: 0 })} />
              {part('vignette', 'Dark or light edges')}
              <p className="aside">Double-click a slider to put it back.</p>
            </>
          ) : <Curves look={look} bars={bars} onChange={(curves) => set({ curves })} />}
          <Presets toolId={tool.id} options={look} onLoad={(v) => { const got = lookSchema.safeParse(v); if (got.success) setLook(got.data) }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add pictures to adjust" /> : (
        <>
          {problem ? <div className="outcome"><h2 className="display">{problem}</h2><p>It may be damaged, or its extension may not match what is inside.</p></div> : (
            <div className="compare">
              <Live url={preview.url} alt={current.name} look={before ? PLAIN : look} onBroken={setBroken} onBars={setBars} />
              <button className="btn small zoom-btn" aria-pressed={before} onClick={() => setBefore(!before)}>{before ? 'Show the result' : 'Show the original'}</button>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}

/** The picture with the look applied as the sliders move. */
function Live({ url, alt, look, onBroken, onBars }: { url: string | null; alt: string; look: Look; onBroken: (url: string) => void; onBars: (b: number[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const [source, setSource] = useState<ImageData | null>(null)
  const tell = useRef({ onBroken, onBars })
  useEffect(() => { tell.current = { onBroken, onBars } })
  useEffect(() => {
    if (!url) return
    let gone = false
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      if (gone) return
      const k = Math.min(1, 1300 / Math.max(image.naturalWidth, image.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(image.naturalWidth * k))
      c.height = Math.max(1, Math.round(image.naturalHeight * k))
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.imageSmoothingQuality = 'high'
      g.drawImage(image, 0, 0, c.width, c.height)
      const got = g.getImageData(0, 0, c.width, c.height)
      const bars = Array.from({ length: 64 }, () => 0)
      for (let i = 0; i < got.data.length; i += 16) bars[(got.data[i]! * 0.2126 + got.data[i + 1]! * 0.7152 + got.data[i + 2]! * 0.0722) >> 2]!++
      setSource(got)
      tell.current.onBars(bars)
    }
    image.onerror = () => { if (!gone) tell.current.onBroken(url) }
    image.src = url
    return () => { gone = true }
  }, [url])
  useEffect(() => {
    if (!source) return
    const frame = requestAnimationFrame(() => {
      const c = canvas.current!
      const copy = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height)
      applyLook(copy.data, copy.width, copy.height, look)
      if (c.width !== copy.width || c.height !== copy.height) { c.width = copy.width; c.height = copy.height }
      c.getContext('2d')!.putImageData(copy, 0, 0)
      c.dataset['ready'] = 'true'
    })
    return () => cancelAnimationFrame(frame)
  }, [source, look])
  const scale = source && space.width ? Math.min(space.width / source.width, space.height / source.height) : 0
  return <div className="page-fit" ref={room}><canvas ref={canvas} role="img" aria-label={alt} style={{ width: (source?.width ?? 0) * scale, height: (source?.height ?? 0) * scale }} /></div>
}

function Curves({ look, bars, onChange }: { look: Look; bars: number[]; onChange: (c: Look['curves']) => void }) {
  const [channel, setChannel] = useState<Channel>('all')
  const svg = useRef<SVGSVGElement>(null)
  const held = useRef<number | null>(null)
  const points = look.curves[channel]
  const put = (p: Point[]): void => onChange({ ...look.curves, [channel]: p })
  const at = (e: PointerEvent): Point => { const r = svg.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))] }
  /** Keeps points in order, and the ends at the ends. */
  const shift = (i: number, [x, y]: Point): void => put(points.map((p, k) => (k !== i ? p : [i === 0 ? Math.min(x, points[1]![0] - 0.02) : i === points.length - 1 ? Math.max(x, points[i - 1]![0] + 0.02) : Math.min(points[i + 1]![0] - 0.02, Math.max(points[i - 1]![0] + 0.02, x)), y])))
  const down = (e: PointerEvent): void => {
    if (e.button !== 0) return
    const p = at(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    const near = points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.06)
    if (near >= 0) { held.current = near; return }
    const i = points.findIndex((q) => q[0] > p[0])
    if (points.length >= 12 || i <= 0 || p[0] - points[i - 1]![0] < 0.02 || points[i]![0] - p[0] < 0.02) return
    put([...points.slice(0, i), p, ...points.slice(i)])
    held.current = i
  }
  const key = (e: KeyboardEvent, i: number): void => {
    const step = e.shiftKey ? 0.05 : 0.01
    const [dx, dy] = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, Point>)[e.key] ?? [0, 0]
    if (dx || dy) { e.preventDefault(); shift(i, [Math.min(1, Math.max(0, points[i]![0] + dx)), Math.min(1, Math.max(0, points[i]![1] + dy))]) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && i > 0 && i < points.length - 1) { e.preventDefault(); put(points.filter((_, k) => k !== i)) }
  }
  const top = Math.max(1, ...bars)
  const line = [...curveTable(points)].map((v, i) => `${i ? 'L' : 'M'}${(i / 255) * 100} ${(1 - Math.min(1, Math.max(0, v))) * 100}`).join('')
  return (
    <>
      <Segmented label="Channel" value={channel} onChange={setChannel} options={[['all', 'All'], ['red', 'Red'], ['green', 'Green'], ['blue', 'Blue']]} />
      <svg ref={svg} className="curve" data-channel={channel} viewBox="0 0 100 100" preserveAspectRatio="none" onPointerDown={down} onPointerMove={(e) => { if (held.current !== null) shift(held.current, at(e)) }} onPointerUp={() => { held.current = null }} onPointerCancel={() => { held.current = null }}>
        <path className="bars" d={bars.map((b, i) => `M${(i + 0.5) * (100 / 64)} 100V${100 - Math.sqrt(b / top) * 92}`).join('')} />
        <path className="grid" d="M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0" />
        <path className="line" d={line} />
        {points.map((p, i) => <ellipse key={i} cx={p[0] * 100} cy={(1 - p[1]) * 100} rx={2} ry={2.9} tabIndex={0} role="button" aria-label={`Point ${i + 1} of ${points.length}: ${Math.round(p[0] * 100)} becomes ${Math.round(p[1] * 100)}`} onKeyDown={(e) => key(e, i)} onDoubleClick={() => { if (i > 0 && i < points.length - 1) put(points.filter((_, k) => k !== i)) }} />)}
      </svg>
      <div className="setting-row"><span className="aside">Click the line to add a point. Double-click a point to remove it.</span><button className="btn quiet small" onClick={() => put([[0, 0], [1, 1]])}>Reset</button></div>
    </>
  )
}
