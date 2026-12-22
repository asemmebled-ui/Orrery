import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useRoom } from './PdfPages'

export interface Fitted { width: number; height: number; /** Screen pixels for each picture pixel. */ scale: number }
interface Props { url: string | null; alt: string; /** The true size, when the picture on show is a smaller stand-in. */ size?: { width: number; height: number } | null; dim?: boolean; /** A colour to show through the clear parts, instead of the chequered pattern. */ behind?: string | null; onError?: () => void; children?: (f: Fitted) => ReactNode }

/** A picture as large as the space allows, with room to draw over it in the picture's own pixels. */
export function PictureFit({ url, alt, size, dim, behind, onError, children }: Props) {
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const real = size ?? natural
  const scale = real && space.width ? Math.min(space.width / real.width, space.height / real.height, 4) : 0
  return (
    <div className="page-fit" ref={room}>
      {url && (
        <div className="picture-box" style={{ width: (real?.width ?? 0) * scale, height: (real?.height ?? 0) * scale, ...(behind ? { background: behind } : {}) }} data-dim={dim}>
          <img src={url} alt={alt} draggable={false} onError={onError} onLoad={(e) => setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />
          {real && scale > 0 && children?.({ ...real, scale })}
        </div>
      )}
    </div>
  )
}

/** The original and the result in the same place, with a line to drag between them. */
export function Compare({ before, after, alt, loading, size, labels = ['Before', 'After'] }: { before: string | null; after: string | null; alt: string; loading: boolean; /** Size of the result, for looking at it pixel for pixel. */ size: { width: number; height: number } | null; labels?: [string, string] }) {
  const [at, setAt] = useState(50)
  const [close, setClose] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const real = size ?? natural
  const fit = real && space.width ? Math.min(space.width / real.width, space.height / real.height, 4) : 0
  const scale = close ? 1 / devicePixelRatio : fit
  const move = (e: PointerEvent): void => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = box.current!.getBoundingClientRect()
    setAt(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)))
  }
  const key = (e: KeyboardEvent): void => {
    const by = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0
    if (by) { e.preventDefault(); setAt((v) => Math.min(100, Math.max(0, v + by))) }
  }
  return (
    <div className="compare">
      <div className="page-fit" data-close={close} ref={room}>
        <div className="picture-box" ref={box} data-dim={loading} style={{ width: (real?.width ?? 0) * scale, height: (real?.height ?? 0) * scale }}>
          {after && <img src={after} alt={`${alt}, after`} draggable={false} onLoad={(e) => setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />}
          {before && <img src={before} alt={`${alt}, before`} draggable={false} style={after ? { clipPath: `inset(0 ${100 - at}% 0 0)` } : undefined} onLoad={(e) => { if (!after) setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }) }} />}
          {after && before && (
            <div className="divide" style={{ left: `${at}%` }} role="slider" tabIndex={0} aria-label="Move the line between before and after" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at)} onKeyDown={key} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={move}>
              <span className="tag" data-side="left">{labels[0]}</span><span className="tag" data-side="right">{labels[1]}</span>
            </div>
          )}
        </div>
      </div>
      <button className="btn small zoom-btn" aria-pressed={close} onClick={() => setClose(!close)}>{close ? 'Show it all' : 'Actual pixels'}</button>
    </div>
  )
}
