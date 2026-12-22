import 'pdfjs-dist/web/pdf_viewer.css'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { pdfjs } from '../../renderer/lib/pdf'
import type { Seal } from './Signature'
import { BASE, LINE, strokePath, type Mark } from './options'

export type Tool = 'move' | 'highlight' | 'pen' | 'text' | 'sign'
export type Answers = Record<string, string | string[]>
export interface Style { highlight: string; pen: string; width: number; ink: string; size: number }
interface Box { x: number; y: number; w: number; h: number }

export interface Question { id: string; name: string; kind: 'text' | 'lines' | 'tick' | 'radio' | 'choice'; box: Box; on: string; value: string | string[]; options: { value: string; shown: string }[]; many: boolean; max: number; locked: boolean }

/** The form boxes on a page. */
export async function questionsOn(doc: PDFDocumentProxy, page: number): Promise<Question[]> {
  const p = await doc.getPage(page)
  const view = p.getViewport({ scale: 1 / p.userUnit })
  type Raw = { subtype: string; fieldType?: string; fieldName?: string; id: string; rect: number[]; annotationFlags: number; fieldValue?: string | string[] | null; checkBox?: boolean; radioButton?: boolean; exportValue?: string; buttonValue?: string; multiLine?: boolean; multiSelect?: boolean; maxLen?: number; readOnly?: boolean; options?: { exportValue: string; displayValue: string }[] }
  return ((await p.getAnnotations()) as Raw[]).flatMap((a): Question[] => {
    // 2 is hidden and 32 is "do not show".
    if (a.subtype !== 'Widget' || !a.fieldName || a.annotationFlags & 34) return []
    const kind = a.fieldType === 'Tx' ? (a.multiLine ? 'lines' : 'text') : a.fieldType === 'Ch' ? 'choice' : a.checkBox ? 'tick' : a.radioButton ? 'radio' : null
    if (!kind) return []
    const [[x1, y1], [x2, y2]] = [view.convertToViewportPoint(a.rect[0]!, a.rect[1]!), view.convertToViewportPoint(a.rect[2]!, a.rect[3]!)] as [[number, number], [number, number]]
    return [{
      id: a.id, name: a.fieldName, kind, box: { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }, on: a.exportValue ?? a.buttonValue ?? 'Yes',
      value: a.fieldValue ?? '', options: (a.options ?? []).map((o) => ({ value: o.exportValue, shown: o.displayValue })), many: Boolean(a.multiSelect), max: a.maxLen ?? 0, locked: Boolean(a.readOnly)
    }]
  })
}

/** Joins the pieces of a text selection that sit on the same line. */
function join(boxes: Box[]): Box[] {
  const out: Box[] = []
  for (const b of boxes.sort((p, q) => p.y - q.y || p.x - q.x)) {
    const same = out.find((o) => Math.abs(o.y + o.h / 2 - (b.y + b.h / 2)) < Math.min(o.h, b.h) * 0.5 && b.x <= o.x + o.w + b.h * 0.6 && b.x + b.w >= o.x - b.h * 0.6)
    if (!same) { out.push({ ...b }); continue }
    const [x, y] = [Math.min(same.x, b.x), Math.min(same.y, b.y)]
    Object.assign(same, { w: Math.max(same.x + same.w, b.x + b.w) - x, h: Math.max(same.y + same.h, b.y + b.h) - y, x, y })
  }
  return out
}

interface Props {
  doc: PDFDocumentProxy; page: number; width: number; height: number; scale: number
  tool: Tool; onTool: (t: Tool) => void; style: Style; seal: Seal | null
  marks: Mark[]; onMarks: (m: Mark[]) => void; chosen: number | null; onChoose: (i: number | null) => void
  questions: Question[]; answers: Answers; onAnswer: (name: string, value: string | string[]) => void
}

/** Everything drawn over a page: marks, form boxes, and what is being added right now. */
export function Board({ doc, page, width, height, scale, tool, onTool, style, seal, marks, onMarks, chosen, onChoose, questions, answers, onAnswer }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const [hasText, setHasText] = useState(true)
  const [draft, setDraft] = useState<Mark | null>(null)
  const [writing, setWriting] = useState<{ index: number | null; x: number; y: number; size: number; colour: string; text: string } | null>(null)
  const from = useRef<[number, number] | null>(null)
  const grab = useRef<{ start: [number, number]; mark: Mark; corner: boolean } | null>(null)

  useEffect(() => {
    if (tool !== 'highlight') return
    const host = words.current!
    let gone = false
    let layer: InstanceType<typeof pdfjs.TextLayer> | null = null
    void doc.getPage(page).then(async (p) => {
      const content = await p.getTextContent()
      if (gone) return
      setHasText(content.items.some((i) => 'str' in i && i.str.trim()))
      host.replaceChildren()
      layer = new pdfjs.TextLayer({ textContentSource: content, container: host, viewport: p.getViewport({ scale: 1 / p.userUnit }) })
      await layer.render()
    }).catch(() => { /* closed */ })
    return () => { gone = true; layer?.cancel(); host.replaceChildren() }
  }, [doc, page, tool])

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * width, ((e.clientY - r.top) / r.height) * height]
  }
  const put = (m: Mark): void => onMarks([...marks, m])
  const swap = (i: number, m: Mark): void => onMarks(marks.map((o, k) => (k === i ? m : o)))
  const shift = (m: Mark, dx: number, dy: number): Mark =>
    m.kind === 'pen' ? { ...m, points: m.points.map(([x, y]) => [x + dx, y + dy]) } : m.kind === 'highlight' ? { ...m, boxes: m.boxes.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy })) } : { ...m, x: m.x + dx, y: m.y + dy }

  const down = (e: PointerEvent): void => {
    if (e.button !== 0) return
    const p = at(e)
    if (tool === 'move') return onChoose(null)
    if (tool === 'text') {
      if (writing) return
      e.preventDefault()
      return setWriting({ index: null, x: p[0], y: p[1] - style.size * 0.6, size: style.size, colour: style.ink, text: '' })
    }
    if (tool === 'sign') {
      if (!seal) return
      const w = Math.min(width * 0.32, seal.width / 2)
      const h = (w * seal.height) / seal.width
      put({ kind: 'picture', page, x: p[0] - w / 2, y: p[1] - h / 2, w, h, png: seal.png })
      onChoose(marks.length)
      return onTool('move')
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    from.current = p
    setDraft(tool === 'pen' ? { kind: 'pen', page, colour: style.pen, width: style.width, points: [p] } : { kind: 'highlight', page, colour: style.highlight, boxes: [{ x: p[0], y: p[1], w: 0.1, h: 0.1 }] })
  }
  const move = (e: PointerEvent): void => {
    if (!draft || !from.current) return
    const [x, y] = at(e)
    if (draft.kind === 'pen') {
      const last = draft.points.at(-1)!
      if (Math.hypot(x - last[0], y - last[1]) * scale > 1.5) setDraft({ ...draft, points: [...draft.points, [x, y]] })
    } else setDraft({ kind: 'highlight', page, colour: style.highlight, boxes: [{ x: Math.min(x, from.current[0]), y: Math.min(y, from.current[1]), w: Math.abs(x - from.current[0]), h: Math.abs(y - from.current[1]) }] })
  }
  const up = (): void => {
    if (draft && (draft.kind !== 'highlight' || (draft.boxes[0]!.w > 2 && draft.boxes[0]!.h > 2))) put(draft)
    from.current = null
    setDraft(null)
  }
  const select = (): void => {
    const s = window.getSelection()
    if (!s || s.isCollapsed || !s.rangeCount || !words.current?.contains(s.anchorNode)) return
    const r = svg.current!.getBoundingClientRect()
    const k = width / r.width
    const range = s.getRangeAt(0)
    // Only the words themselves count, not the empty boxes around them.
    const boxes = [...words.current.querySelectorAll('span')].filter((el) => !el.children.length && range.intersectsNode(el)).flatMap((el) => {
      const part = document.createRange()
      part.selectNodeContents(el)
      if (el.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset)
      if (el.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset)
      return part.collapsed ? [] : [...part.getClientRects()]
    }).filter((b) => b.width > 0.5 && b.height > 1).map((b) => ({ x: (b.left - r.left) * k, y: (b.top - r.top) * k, w: b.width * k, h: b.height * k }))
    s.removeAllRanges()
    if (boxes.length) put({ kind: 'highlight', page, colour: style.highlight, boxes: join(boxes) })
  }

  const hold = (e: PointerEvent, i: number, corner = false): void => {
    if (tool !== 'move' || e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { start: at(e), mark: marks[i]!, corner }
    onChoose(i)
  }
  const drag = (e: PointerEvent, i: number): void => {
    const g = grab.current
    if (!g) return
    const [x, y] = at(e)
    const [dx, dy] = [x - g.start[0], y - g.start[1]]
    if (g.corner && g.mark.kind === 'picture') {
      const w = Math.max(8, g.mark.w + Math.max(dx, (dy * g.mark.w) / g.mark.h))
      swap(i, { ...g.mark, w, h: (w * g.mark.h) / g.mark.w })
    } else if (dx || dy) swap(i, shift(g.mark, dx, dy))
  }
  const key = (e: KeyboardEvent, i: number): void => {
    const step = e.shiftKey ? 10 : 1
    const [dx, dy] = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    if (dx || dy) { e.preventDefault(); swap(i, shift(marks[i]!, dx, dy)) }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onMarks(marks.filter((_, k) => k !== i)); onChoose(null) }
    if (e.key === 'Enter') { e.preventDefault(); edit(i) }
  }
  const edit = (i: number): void => { const m = marks[i]!; if (m.kind === 'text') { onChoose(i); setWriting({ index: i, x: m.x, y: m.y, size: m.size, colour: m.colour, text: m.text }) } }
  const finish = (): void => {
    if (!writing) return
    const { index, text, ...rest } = writing
    const good = text.trimEnd()
    if (index !== null) onMarks(good ? marks.map((m, k) => (k === index ? { kind: 'text', page, ...rest, text: good } : m)) : marks.filter((_, k) => k !== index))
    else if (good) put({ kind: 'text', page, ...rest, text: good })
    setWriting(null)
  }
  const shape = (m: Mark, i: number): ReactNode => (writing?.index === i ? null : <Shape mark={m} />)
  const name = (m: Mark): string => (m.kind === 'text' ? `Text: ${m.text.slice(0, 40)}` : m.kind === 'pen' ? 'Drawing' : m.kind === 'highlight' ? 'Highlight' : 'Signature')
  const picked = chosen !== null ? marks[chosen] : undefined
  const words2 = tool === 'highlight' && hasText

  return (
    <div className="board" data-tool={tool} onPointerDown={(e) => { if (e.target === e.currentTarget) onChoose(null) }} style={{ '--total-scale-factor': scale, '--scale-round-x': '1px', '--scale-round-y': '1px' } as React.CSSProperties}>
      {questions.map((q) => <Ask key={q.id} q={q} scale={scale} value={answers[q.name] ?? q.value} onAnswer={(v) => onAnswer(q.name, v)} />)}
      <svg ref={svg} viewBox={`0 0 ${width} ${height}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDraft(null) }}>
        {marks.map((m, i) => m.page === page && (
          <g
            key={i} className="mark" data-kind={m.kind} tabIndex={tool === 'move' ? 0 : -1} role="button" aria-label={name(m)} aria-pressed={i === chosen}
            onPointerDown={(e) => hold(e, i)} onPointerMove={(e) => drag(e, i)} onPointerUp={() => { grab.current = null }} onDoubleClick={() => { if (tool === 'move') edit(i) }}
            onFocus={() => { if (tool === 'move') onChoose(i) }} onKeyDown={(e) => key(e, i)}
          >
            {shape(m, i)}
          </g>
        ))}
        {draft && <Shape mark={draft} />}
        {picked && picked.page === page && chosen !== null && !writing && <Outline mark={picked} scale={scale} onHold={(e) => hold(e, chosen, true)} onDrag={(e) => drag(e, chosen)} onDrop={() => { grab.current = null }} />}
      </svg>
      <div ref={words} className="textLayer words" hidden={!words2} onPointerUp={select} />
      {writing && (
        <textarea
          autoFocus className="writing" aria-label="Text to add" spellCheck={false} value={writing.text} rows={writing.text.split('\n').length} cols={Math.max(8, ...writing.text.split('\n').map((l) => l.length + 2))}
          style={{ left: writing.x * scale, top: writing.y * scale, fontSize: writing.size * scale, color: writing.colour, lineHeight: LINE }}
          onChange={(e) => setWriting({ ...writing, text: e.target.value })} onBlur={finish}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur() } }}
        />
      )}
    </div>
  )
}

function Shape({ mark: m }: { mark: Mark }) {
  if (m.kind === 'highlight') return <>{m.boxes.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill={m.colour} />)}</>
  if (m.kind === 'pen') return <><path className="reach" d={strokePath(m.points)} strokeWidth={Math.max(14, m.width)} /><path d={strokePath(m.points)} fill="none" stroke={m.colour} strokeWidth={m.width} strokeLinecap="round" /></>
  if (m.kind === 'picture') return <image href={m.png} x={m.x} y={m.y} width={m.w} height={m.h} preserveAspectRatio="none" />
  return <text className="page-text" fontSize={m.size} fill={m.colour}>{m.text.split('\n').map((l, i) => <tspan key={i} x={m.x} y={m.y + m.size * (BASE + i * LINE)}>{l || ' '}</tspan>)}</text>
}

function extent(m: Mark): Box {
  if (m.kind === 'picture') return m
  if (m.kind === 'text') return { x: m.x, y: m.y, w: Math.max(...m.text.split('\n').map((l) => [...l].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.54), 0))) * m.size, h: m.text.split('\n').length * m.size * LINE }
  const pts = m.kind === 'pen' ? m.points : m.boxes.flatMap((b): [number, number][] => [[b.x, b.y], [b.x + b.w, b.y + b.h]])
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  const [x, y] = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b))]
  return { x, y, w: xs.reduce((a, b) => Math.max(a, b)) - x, h: ys.reduce((a, b) => Math.max(a, b)) - y }
}

function Outline({ mark, scale, onHold, onDrag, onDrop }: { mark: Mark; scale: number; onHold: (e: PointerEvent) => void; onDrag: (e: PointerEvent) => void; onDrop: () => void }) {
  const b = extent(mark)
  const gap = 4 / scale
  const s = 11 / scale
  return (
    <>
      <rect className="around" x={b.x - gap} y={b.y - gap} width={b.w + gap * 2} height={b.h + gap * 2} strokeWidth={1.5 / scale} />
      {mark.kind === 'picture' && <rect className="corner" x={b.x + b.w + gap - s / 2} y={b.y + b.h + gap - s / 2} width={s} height={s} onPointerDown={onHold} onPointerMove={onDrag} onPointerUp={onDrop} />}
    </>
  )
}

function Ask({ q, scale, value, onAnswer }: { q: Question; scale: number; value: string | string[]; onAnswer: (v: string | string[]) => void }) {
  const at = { left: q.box.x * scale, top: q.box.y * scale, width: q.box.w * scale, height: q.box.h * scale, fontSize: Math.max(8, Math.min(q.box.h * 0.62, 12) * scale) }
  const one = Array.isArray(value) ? (value[0] ?? '') : value
  const props = { className: 'answer', style: at, 'aria-label': q.name, title: q.name, disabled: q.locked }
  if (q.kind === 'tick') return <input {...props} type="checkbox" checked={one === q.on} onChange={(e) => onAnswer(e.target.checked ? q.on : '')} />
  if (q.kind === 'radio') return <input {...props} type="radio" name={`pdf-${q.name}`} checked={one === q.on} onChange={() => onAnswer(q.on)} />
  if (q.kind === 'choice') {
    return (
      <select {...props} multiple={q.many} value={q.many ? (Array.isArray(value) ? value : [value]) : one} onChange={(e) => onAnswer(q.many ? [...e.target.selectedOptions].map((o) => o.value) : e.target.value)}>
        {!q.many && !q.options.some((o) => o.value === '') && <option value="" />}
        {q.options.map((o) => <option key={o.value} value={o.value}>{o.shown}</option>)}
      </select>
    )
  }
  const text = { ...props, value: one, spellCheck: false, autoComplete: 'off', maxLength: q.max || 20000, onChange: (e: { target: { value: string } }) => onAnswer(e.target.value) }
  return q.kind === 'lines' ? <textarea {...text} /> : <input {...text} />
}
