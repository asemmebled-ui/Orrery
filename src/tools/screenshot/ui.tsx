import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Check, Colour, Segmented, Slider } from '../../renderer/components/controls'
import { Icon } from '../../renderer/components/Icon'
import { useRoom } from '../../renderer/components/PdfPages'
import { FileStrip, JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { call, useUi } from '../../renderer/lib/store'
import { draw, isReal, textSize, type Mark, type Point, type Tool } from './marks'
import tool from './manifest'

const TOOLS: [Tool, string, string][] = [['arrow', 'Arrow', 'M5 19 19 5 M10 5h9v9'], ['box', 'Box', 'M4 6h16v12H4z'], ['pen', 'Draw', 'M4 20l4-1L19 8l-3-3L5 16z'], ['light', 'Highlight', 'M4 20h9 M6 15l9-10 4 4-10 9H6z'], ['text', 'Text', 'M5 6V4h14v2 M12 4v16 M9 20h6'], ['blur', 'Blur', 'M4 4h5v5H4z M15 4h5v5h-5z M9.5 9.5h5v5h-5z M4 15h5v5H4z M15 15h5v5h-5z'], ['cover', 'Cover', 'M4 6h16v12H4z M4 12h16 M4 9h16 M4 15h16']]
const NONE: Mark[] = []

/** Measures itself from the moment it appears, which is only once there is a picture. */
function Room({ onSize, children }: { onSize: (s: { width: number; height: number }) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const size = useRoom(box)
  useEffect(() => onSize(size), [size, onSize])
  return <div className="page-fit" ref={box}>{children}</div>
}

export default function Screenshot() {
  const { files, job, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const keys = useUi((s) => s.app.settings.captureHotkey)
  const works = useUi((s) => s.info?.captureActive ?? false)
  const current = files.find((f) => f.path === picked) ?? files.at(-1)
  const shown = usePreview('image-converter', current)
  const [all, setAll] = useState<Record<string, Mark[]>>({})
  const [use, setUse] = useState<Tool>('arrow')
  const [colour, setColour] = useState('#e5484d')
  const [width, setWidth] = useState(1)
  const [as, setAs] = useState<'png' | 'jpg'>('png')
  const [later, setLater] = useState(false)
  const [image, setImage] = useState<{ url: string; img: HTMLImageElement } | null>(null)
  const [now, setNow] = useState<Mark | null>(null)
  const [writing, setWriting] = useState<Point | null>(null)
  const [space, setSpace] = useState({ width: 0, height: 0 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const url = shown.url
  useEffect(() => { if (!url) return; let gone = false; const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { if (!gone) setImage({ url, img }) }; img.src = url; return () => { gone = true } }, [url])
  const img = image?.url === url ? image?.img : undefined
  const marks = (current && all[current.path]) ?? NONE
  const [w, h] = [img?.naturalWidth ?? 0, img?.naturalHeight ?? 0]
  const k = w && space.width ? Math.min(space.width / w, space.height / h, 2) : 0
  // Lines keep their look whatever the size of the picture.
  const line = Math.max(3, Math.round(Math.max(w, h) / 260)) * width
  const put = useCallback((change: (m: Mark[]) => Mark[]): void => { if (current) setAll((a) => ({ ...a, [current.path]: change(a[current.path] ?? []) })) }, [current])
  const undo = useCallback((): void => put((m) => m.slice(0, -1)), [put])
  useEffect(() => {
    const c = canvas.current
    if (!c || !img) return
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    for (const m of now ? [...marks, now] : marks) draw(g, m, img)
  }, [img, marks, now, w, h, job])
  useEffect(() => { const on = (e: KeyboardEvent): void => { if (e.ctrlKey && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) { e.preventDefault(); undo() } }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on) }, [undo])

  const at = (e: PointerEvent): Point => { const r = canvas.current!.getBoundingClientRect(); return { x: Math.min(w, Math.max(0, (e.clientX - r.left) / k)), y: Math.min(h, Math.max(0, (e.clientY - r.top) / k)) } }
  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || !img) return
    const p = at(e)
    if (use === 'text') { e.preventDefault(); return setWriting(writing ? null : p) }
    e.currentTarget.setPointerCapture(e.pointerId)
    setNow({ id: Date.now(), tool: use, colour: use === 'cover' ? '#101318' : colour, width: line, points: [p, p] })
  }
  const move = (e: PointerEvent): void => { if (now) { const p = at(e); setNow({ ...now, points: now.tool === 'pen' || now.tool === 'light' ? [...now.points, p] : [now.points[0]!, p] }) } }
  const up = (): void => { if (now && isReal(now)) put((m) => [...m, now]); setNow(null) }
  const write = (text: string): void => { if (writing && text.trim()) put((m) => [...m, { id: Date.now(), tool: 'text', colour, width: line, points: [writing], text }]); setWriting(null) }
  const picture = async (): Promise<Blob> => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d')!; g.drawImage(img!, 0, 0); for (const m of marks) draw(g, m, img!); return c.convertToBlob({ type: 'image/png' }) }
  const copy = async (): Promise<void> => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]); useUi.getState().notify('Picture copied. Paste it into a chat.') } catch { useUi.getState().notify('Windows would not let Orrery copy that. Try again.', 'error') } }
  const save = async (): Promise<void> => {
    const f = await call('files:saveClipboardImage', new Uint8Array(await (await picture()).arrayBuffer()))
    const plain = current!.name.replace(/\.[^.]+$/, '')
    if (f) await start({ name: /^Screenshot \d/.test(plain) ? plain.replace(/ [0-9a-f]{4}$/, '') : `${plain}-marked`, ext: as }, [f])
  }

  return (
    <ToolFrame
      tool={tool}
      action={current ? { label: 'Save the picture', disabled: !img || job?.status === 'running', run: () => void save() } : { label: 'Take a screenshot', run: () => void call('capture:start', { wait: later ? 3 : 0 }) }}
      settings={
        <>
          {current && !job && (
            <>
              <div className="mark-tools" role="radiogroup" aria-label="Mark with">{TOOLS.map(([id, name, path]) => <button key={id} role="radio" aria-checked={use === id} className="btn" onClick={() => { setUse(id); setWriting(null) }}><Icon path={path} size={17} />{name}</button>)}</div>
              {use !== 'blur' && use !== 'cover' && <Colour label="Colour" value={colour} onChange={setColour} />}
              {use !== 'blur' && use !== 'cover' && <Slider label={use === 'text' ? 'Size' : 'Thickness'} min={0.5} max={4} step={0.25} decimals={2} unit="×" value={width} onChange={setWidth} />}
              {use === 'blur' && <p className="caution" role="note">Blurred words can sometimes be worked out again. For passwords and addresses, use Cover.</p>}
              <div className="chips"><button className="btn small" disabled={!marks.length} title="Ctrl+Z" onClick={undo}>Undo</button><button className="btn small" disabled={!marks.length} onClick={() => put(() => [])}>Remove all marks</button><button className="btn small" disabled={!img} onClick={() => void copy()}>Copy the picture</button></div>
              <Segmented label="File" value={as} onChange={setAs} options={[['png', 'PNG'], ['jpg', 'JPG']]} />
            </>
          )}
          {!current && <Check checked={later} onChange={setLater} note="Time to open a menu first.">Wait three seconds</Check>}
          {current && !job && <div><button className="btn small" onClick={() => void call('capture:start', { wait: 0 })}>Take another</button></div>}
          <p className="aside">{keys && works ? <>From any program, press <kbd>{keys}</kbd>.</> : 'You can set keys for this in Settings, to use it from any program.'}</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} again="Back to the picture" /> : !current ? (
        <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">Freeze the screen, draw a rectangle</h2><p>Orrery steps aside first. Afterwards you can add arrows, text and boxes, or hide something.</p><button className="btn" onClick={() => void pickInto(tool)}>Mark up a picture instead</button></div>
      ) : (
        <>
          <Room onSize={setSpace}>
            {shown.problem ? <p>{shown.problem}</p> : (
              <div className="picture-box marking" data-tool={use} style={{ width: w * k, height: h * k }}>
                <canvas ref={canvas} aria-label="The picture with its marks" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setNow(null)} />
                {writing && <textarea className="mark-text" aria-label="Text to add" autoFocus rows={1} style={{ left: writing.x * k, top: writing.y * k, fontSize: textSize(line) * k, color: colour }} onBlur={(e) => write(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setWriting(null); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); write(e.currentTarget.value) } }} />}
              </div>
            )}
          </Room>
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
