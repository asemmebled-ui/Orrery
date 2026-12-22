import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { bounds, fit, pull, type Crop, type Handle, type Size } from '../../shared/crop'

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
interface Props { /** The picture after quarter turns. */ base: Size; angle?: number; /** Screen pixels for each picture pixel. */ k: number; crop: Crop; ratio: number | null; circle?: boolean; onCrop: (c: Crop) => void }

/** A crop to drag, resize or move with the keyboard, drawn over a picture of any kind. */
export function CropFrame({ base, angle = 0, k, crop, ratio, circle = false, onCrop }: Props) {
  const grab = useRef<{ x: number; y: number; crop: Crop } | null>(null)
  const box = bounds(base, angle)
  const down = (e: PointerEvent): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { x: e.clientX, y: e.clientY, crop }
  }
  const drag = (e: PointerEvent, handle: Handle | null): void => {
    const g = grab.current
    if (!g || !k) return
    e.stopPropagation()
    const [dx, dy] = [(e.clientX - g.x) / k, (e.clientY - g.y) / k]
    onCrop(handle ? pull(base, angle, g.crop, handle, dx, dy, ratio) : fit(base, angle, { ...g.crop, cx: g.crop.cx + dx, cy: g.crop.cy + dy }))
  }
  const up = (): void => { grab.current = null }
  const onKey = (e: KeyboardEvent): void => {
    const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    if (!dx && !dy) return
    e.preventDefault()
    const n = e.ctrlKey ? 1 : 10
    onCrop(e.shiftKey ? pull(base, angle, crop, dx ? 'e' : 's', dx * n, dy * n, ratio) : fit(base, angle, { ...crop, cx: crop.cx + dx * n, cy: crop.cy + dy * n }))
  }

  return (
    <div
      className="crop" data-circle={circle} tabIndex={0} role="group" aria-label="Crop area. Arrow keys move it, and Shift with arrow keys resizes it."
      style={{ left: (box.width / 2 + crop.cx - crop.w / 2) * k, top: (box.height / 2 + crop.cy - crop.h / 2) * k, width: crop.w * k, height: crop.h * k }}
      onPointerDown={down} onPointerMove={(e) => drag(e, null)} onPointerUp={up} onPointerCancel={up} onKeyDown={onKey}
    >
      <span className="shade" />
      <span className="thirds" />
      {HANDLES.map((h) => <span key={h} className="handle" data-at={h} onPointerDown={down} onPointerMove={(e) => drag(e, h)} onPointerUp={up} onPointerCancel={up} />)}
    </div>
  )
}
