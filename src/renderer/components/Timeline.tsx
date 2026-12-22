import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { formatTime } from '../../shared/time'

interface Props { duration: number; start: number; end: number; at: number; frames?: FileInfo[]; /** Drawn in place of pictures, such as a waveform. */ children?: ReactNode; tall?: boolean; /** Where a fast cut will really begin. */ realStart?: number; onRange: (start: number, end: number) => void; onSeek: (at: number) => void }
type Part = 'start' | 'end' | 'at'
const SHORTEST = 0.1

/** A strip of pictures with a start and an end to drag. */
export function Timeline({ duration, start, end, at, frames = [], children, tall = false, realStart, onRange, onSeek }: Props) {
  const rail = useRef<HTMLDivElement>(null)
  const held = useRef<Part | null>(null)
  const pct = (t: number): string => `${(t / duration) * 100}%`
  const put = (part: Part, t: number): void => {
    const c = Math.min(duration, Math.max(0, t))
    if (part === 'start') { const s = Math.min(c, end - SHORTEST); onRange(Math.max(0, s), end); onSeek(Math.max(0, s)) }
    else if (part === 'end') { const e = Math.max(c, start + SHORTEST); onRange(start, Math.min(duration, e)); onSeek(Math.min(duration, e)) }
    else onSeek(c)
  }
  const timeAt = (e: PointerEvent): number => {
    const box = rail.current!.getBoundingClientRect()
    return ((e.clientX - box.left) / box.width) * duration
  }
  const down = (part: Part, e: PointerEvent): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    held.current = part
    if (part === 'at') put('at', timeAt(e))
  }
  const move = (e: PointerEvent): void => { if (held.current) { e.stopPropagation(); put(held.current, timeAt(e)) } }
  const up = (): void => { held.current = null }
  const key = (part: Part, value: number, e: KeyboardEvent): void => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 } as Record<string, number>)[e.key]
    if (!step) return
    e.preventDefault()
    put(part, value + step * (e.shiftKey ? 0.04 : 1))
  }
  const knob = (part: 'start' | 'end', value: number) => (
    <div
      className="knob" data-part={part} role="slider" tabIndex={0} aria-label={part === 'start' ? 'Start' : 'End'} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={value} aria-valuetext={formatTime(value, 1)}
      style={{ left: pct(value) }} onPointerDown={(e) => down(part, e)} onPointerMove={(e) => move(e)} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(part, value, e)}
    />
  )
  return (
    <div className="timeline" data-tall={tall}>
      <div className="rail-strip" ref={rail} onPointerDown={(e) => down('at', e)} onPointerMove={(e) => move(e)} onPointerUp={up} onPointerCancel={up}>
        {children ?? <div className="frames">{frames.map((f, i) => <img key={i} src={f.url} alt="" draggable={false} />)}</div>}
        <span className="out" style={{ left: 0, width: pct(start) }} />
        <span className="out" style={{ left: pct(end), right: 0 }} />
        <span className="kept" style={{ left: pct(start), width: pct(end - start) }} />
        {realStart !== undefined && start - realStart > 0.02 && <span className="extra" style={{ left: pct(realStart), width: pct(start - realStart) }} />}
        <span className="now" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={at} aria-valuetext={formatTime(at, 1)} style={{ left: pct(at) }} onKeyDown={(e) => key('at', at, e)} />
        {knob('start', start)}
        {knob('end', end)}
      </div>
      <div className="scale mono" aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{formatTime(duration * f, duration < 20 ? 1 : 0)}</span>)}</div>
    </div>
  )
}
