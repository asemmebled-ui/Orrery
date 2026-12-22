import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Segmented } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { useRoom } from '../../renderer/components/PdfPages'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import { useUi } from '../../renderer/lib/store'
import { compile, CONSTANTS, curve, MathError, show, ticks, type Setting, type View } from './calc'
import tool from './manifest'

interface Line { id: number; text: string; answer: number }
const KEYS = ['7', '8', '9', '/', 'sin(', 'cos(', '4', '5', '6', '*', 'tan(', 'sqrt(', '1', '2', '3', '-', 'ln(', 'log(', '0', '.', 'ans', '+', '^', '!', '(', ')', ',', '%', 'pi', 'e']
const LABEL: Record<string, string> = { '/': '÷', '*': '×', '-': '−', 'sqrt(': '√', pi: 'π' }
const HOME: View = { x0: -10, x1: 10, y0: -6, y1: 6 }
const COLOURS = ['--accent', '--signal', '--danger', '--dim'] as const
const EMPTY: Line[] = []
const NONE: Record<string, number> = {}
const FIRST = ['sin(x)', '']

export default function Calculator() {
  const [mode, setMode] = useDraft<'sum' | 'graph'>('calc:mode', 'sum')
  const [text, setText] = useDraft('calc:text', '')
  const [lines, setLines] = useDraft<Line[]>('calc:lines', EMPTY)
  const [vars, setVars] = useDraft('calc:vars', NONE)
  const [degrees, setDegrees] = useDraft('calc:degrees', false)
  const [curves, setCurves] = useDraft('calc:curves', FIRST)
  const [view, setView] = useDraft<View>('calc:view', HOME)
  const field = useRef<HTMLInputElement>(null)
  const tape = useRef<HTMLUListElement>(null)
  const setting: Setting = useMemo(() => ({ degrees, vars }), [degrees, vars])
  const got = useMemo(() => { if (!text.trim()) return null; try { return { value: compile(text).run(setting) } } catch (e) { return { why: e instanceof MathError ? e.message : 'This could not be worked out' } } }, [text, setting])
  useEffect(() => { if (tape.current) tape.current.scrollTop = tape.current.scrollHeight }, [lines, mode])
  const enter = (): void => {
    if (!got || !('value' in got)) return
    const { sets } = compile(text)
    const answer = got.value!
    setLines((l) => [...l.slice(-199), { id: (l.at(-1)?.id ?? 0) + 1, text: text.trim(), answer }])
    setVars((v) => ({ ...v, ans: answer, ...(sets ? { [sets]: answer } : {}) }))
    setText('')
  }
  const type = (t: string): void => {
    const f = field.current
    if (!f) return
    const [a, b] = [f.selectionStart ?? text.length, f.selectionEnd ?? text.length]
    setText(text.slice(0, a) + t + text.slice(b))
    requestAnimationFrame(() => { f.focus(); f.setSelectionRange(a + t.length, a + t.length) })
  }
  const own = Object.entries(vars).filter(([k]) => k !== 'ans')
  const last = lines.at(-1)
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={mode === 'sum' ? { label: 'Work it out', disabled: !got || !('value' in got), run: enter } : { label: 'Back to the middle', run: () => setView(HOME) }}
      settings={
        <>
          <Segmented label="Mode" value={mode} onChange={setMode} options={[['sum', 'Calculate'], ['graph', 'Graph']]} />
          <Segmented label="Angles" value={degrees ? 'deg' : 'rad'} onChange={(v) => setDegrees(v === 'deg')} options={[['rad', 'Radians'], ['deg', 'Degrees']]} />
          {mode === 'graph' && curves.map((c, i) => <div className="curve-row" key={i}><i data-colour={i} aria-hidden="true" /><input className="input mono" aria-label={`Curve ${i + 1}`} spellCheck={false} placeholder={i ? 'Another curve' : 'x^2'} value={c} aria-invalid={bad(c, setting)} onChange={(e) => setCurves((all) => { const next = all.map((x, k) => (k === i ? e.target.value : x)); return next.at(-1)!.trim() && next.length < COLOURS.length ? [...next, ''] : next })} /></div>)}
          {mode === 'graph' && <p className="aside">Drag to move, and scroll to zoom. Your own names work here too.</p>}
          {own.length > 0 && <div className="field"><span className="label">Your names</span><dl className="facts">{own.map(([k, v]) => <div key={k}><dt className="mono">{k}</dt><dd className="mono">{show(v)} <button className="icon-btn" aria-label={`Forget ${k}`} title="Forget" onClick={() => setVars((all) => Object.fromEntries(Object.entries(all).filter(([x]) => x !== k)))}><Icon path={GLYPH.close} size={13} /></button></dd></div>)}</dl></div>}
          <details className="constants"><summary>Constants</summary><ul>{Object.entries(CONSTANTS).map(([k, c]) => <li key={k}><button title={`${show(c.value)} ${c.unit}`} onClick={() => { if (mode === 'sum') type(k) }}><b className="mono">{k}</b> {c.name}<small className="mono">{show(c.value)} {c.unit}</small></button></li>)}</ul></details>
        </>
      }
    >
      {mode === 'graph' ? <Graph curves={curves} setting={setting} view={view} onView={setView} /> : (
        <div className="calc">
          <ul className="tape" ref={tape} aria-label="Earlier sums">{lines.map((l) => <li key={l.id}><button className="mono" title="Use this again" onClick={() => { setText(l.text); field.current?.focus() }}>{l.text}</button><button className="mono big" title="Use this answer" onClick={() => type(show(l.answer).replace('−', '-'))}>{show(l.answer)}</button></li>)}{!lines.length && <li className="dim">Try 2pi*sqrt(1.2/g), or speed = 340. Names you set can be used again.</li>}</ul>
          <div className="sum-entry">
            <input ref={field} className="mono" aria-label="Sum" autoFocus spellCheck={false} autoComplete="off" placeholder="0" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); enter() } else if (e.key === 'ArrowUp' && last) { e.preventDefault(); setText(last.text) } }} />
            <output className="mono" aria-live="polite" data-bad={Boolean(got && 'why' in got)}>{got ? ('value' in got ? `= ${show(got.value!)}` : got.why) : ''}</output>
          </div>
          <div className="keys">{KEYS.map((k) => <button key={k} className="btn mono" data-digit={/^[\d.]$/.test(k)} onClick={() => type(k)}>{LABEL[k] ?? k.replace('(', k.length > 1 ? '' : '(')}</button>)}</div>
          <div className="chips calc-more"><button className="btn small" disabled={!last} onClick={() => void copyText(show(last!.answer).replace('−', '-'), 'Answer copied')}>Copy the last answer</button><button className="btn small" disabled={!text} onClick={() => setText('')}>Clear</button><button className="btn small" disabled={!lines.length} onClick={() => setLines([])}>Clear the list</button></div>
        </div>
      )}
    </ToolFrame>
  )
}
const bad = (t: string, s: Setting): boolean => { if (!t.trim()) return false; try { compile(t, ['x']).run({ ...s, vars: { ...s.vars, x: 1 } }); return false } catch { return true } }

function Graph({ curves, setting, view, onView }: { curves: string[]; setting: Setting; view: View; onView: (v: View) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height } = useRoom(box)
  const theme = useUi((s) => s.app.settings.theme)
  const grab = useRef<{ x: number; y: number; view: View } | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const ready = useMemo(() => curves.map((c) => { if (!c.trim()) return null; try { return compile(c, ['x']).run } catch { return null } }), [curves])
  const [kx, ky] = [width / (view.x1 - view.x0), height / (view.y1 - view.y0)]
  useEffect(() => {
    const c = canvas.current
    const g = c?.getContext('2d')
    if (!c || !g || !width || !height) return
    const d = devicePixelRatio
    c.width = Math.round(width * d); c.height = Math.round(height * d)
    g.scale(d, d)
    const style = getComputedStyle(c)
    const ink = (n: string): string => style.getPropertyValue(n).trim()
    const [px, py] = [(x: number) => (x - view.x0) * kx, (y: number) => (view.y1 - y) * ky]
    g.font = `12px ${ink('--font-mono')}`
    g.lineWidth = 1
    for (const x of ticks(view.x0, view.x1, width / 90)) { g.strokeStyle = ink(x === 0 ? '--dim' : '--hair'); g.beginPath(); g.moveTo(px(x), 0); g.lineTo(px(x), height); g.stroke(); g.fillStyle = ink('--dim'); if (x) g.fillText(show(x), px(x) + 4, Math.min(height - 6, Math.max(14, py(0) + 14))) }
    for (const y of ticks(view.y0, view.y1, height / 60)) { g.strokeStyle = ink(y === 0 ? '--dim' : '--hair'); g.beginPath(); g.moveTo(0, py(y)); g.lineTo(width, py(y)); g.stroke(); g.fillStyle = ink('--dim'); if (y) g.fillText(show(y), Math.min(width - 52, Math.max(4, px(0) + 5)), py(y) - 4) }
    g.lineWidth = 2
    g.lineJoin = 'round'
    ready.forEach((run, i) => {
      if (!run) return
      g.strokeStyle = ink(COLOURS[i]!)
      for (const part of curve(run, setting, view, width)) { g.beginPath(); part.forEach(([x, y], n) => { const [a, b] = [px(x), Math.min(height * 4, Math.max(-height * 3, py(y)))]; if (n) g.lineTo(a, b); else g.moveTo(a, b) }); g.stroke() }
    })
  }, [ready, setting, view, width, height, theme, kx, ky])
  const values = at === null ? [] : ready.flatMap((run, i) => { if (!run) return []; let y = NaN; try { y = run({ ...setting, vars: { ...setting.vars, x: at } }) } catch { /* not there */ } return [{ i, y }] })
  const zoom = (by: number, cx: number, cy: number): void => { const [mx, my] = [view.x0 + cx / kx, view.y1 - cy / ky]; const w = (view.x1 - view.x0) * by; if (w < 1e-6 || w > 1e9) return; onView({ x0: mx - (mx - view.x0) * by, x1: mx + (view.x1 - mx) * by, y0: my - (my - view.y0) * by, y1: my + (view.y1 - my) * by }) }
  useEffect(() => {
    const b = box.current
    if (!b) return
    const wheel = (e: WheelEvent): void => { e.preventDefault(); const r = b.getBoundingClientRect(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top) }
    b.addEventListener('wheel', wheel, { passive: false })
    return () => b.removeEventListener('wheel', wheel)
  })
  const move = (e: PointerEvent): void => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(view.x0 + (e.clientX - r.left) / kx)
    const h = grab.current
    if (h) { const [dx, dy] = [(e.clientX - h.x) / kx, (e.clientY - h.y) / ky]; onView({ x0: h.view.x0 - dx, x1: h.view.x1 - dx, y0: h.view.y0 + dy, y1: h.view.y1 + dy }) }
  }
  return (
    <div className="graph">
      <div className="graph-room" ref={box} tabIndex={0} role="img" aria-label="Graph. Arrow keys move it, plus and minus zoom."
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); grab.current = { x: e.clientX, y: e.clientY, view } }} onPointerMove={move} onPointerUp={() => { grab.current = null }} onPointerLeave={() => setAt(null)}
        onKeyDown={(e) => { const [w, h] = [(view.x1 - view.x0) / 12, (view.y1 - view.y0) / 12]; const s = ({ ArrowLeft: [-w, 0], ArrowRight: [w, 0], ArrowUp: [0, h], ArrowDown: [0, -h] } as Record<string, [number, number]>)[e.key]; if (s) { e.preventDefault(); onView({ x0: view.x0 + s[0], x1: view.x1 + s[0], y0: view.y0 + s[1], y1: view.y1 + s[1] }) } else if (e.key === '+' || e.key === '=') zoom(1 / 1.3, width / 2, height / 2); else if (e.key === '-') zoom(1.3, width / 2, height / 2) }}>
        <canvas ref={canvas} />
        {at !== null && <span className="cross" style={{ left: (at - view.x0) * kx }} />}
      </div>
      <p className="readout mono" aria-live="off">{at === null ? ' ' : <>x = {show(Number(at.toPrecision(5)))}{values.map((v) => <span key={v.i} data-colour={v.i}>{show(Number(v.y.toPrecision(6)))}</span>)}</>}</p>
    </div>
  )
}
