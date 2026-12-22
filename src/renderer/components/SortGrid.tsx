import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { GLYPH, Icon } from './Icon'

interface Props<T> {
  items: T[]
  label: string
  keyOf: (item: T) => string
  nameOf: (item: T, index: number) => string
  onMove: (from: number, to: number) => void
  onPress?: (item: T, index: number, e: { shiftKey: boolean; ctrlKey: boolean }) => void
  pressed?: (item: T) => boolean
  tile: number
  /** Shows a small button on each tile. It sits beside the tile, because a button inside a button confuses screen readers. */
  onRemove?: (item: T) => void
  children: (item: T, index: number) => ReactNode
}

/** Tiles that can be dragged into order, or moved with the arrow keys. */
export function SortGrid<T>({ items, label, keyOf, nameOf, onMove, onPress, pressed, tile, onRemove, children }: Props<T>) {
  const grid = useRef<HTMLUListElement>(null)
  const hold = useRef<{ key: string; x: number; y: number; moved: boolean } | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)

  const move = (e: PointerEvent): void => {
    const h = hold.current
    if (!h) return
    if (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 6) return
    h.moved = true
    setDragged(h.key)
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-index]')
    const from = items.findIndex((i) => keyOf(i) === h.key)
    if (over && grid.current?.contains(over) && Number(over.dataset['index']) !== from) onMove(from, Number(over.dataset['index']))
  }
  const release = (item: T, index: number, e: PointerEvent): void => {
    if (hold.current && !hold.current.moved) onPress?.(item, index, e)
    hold.current = null
    setDragged(null)
  }
  const key = (item: T, i: number, e: KeyboardEvent): void => {
    if (e.target !== e.currentTarget) return
    if ((e.key === ' ' || e.key === 'Enter') && !e.ctrlKey && onPress) { e.preventDefault(); return onPress(item, i, e) }
    const to = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : -1
    if (to < 0 || to >= items.length) return
    e.preventDefault()
    if (e.ctrlKey) onMove(i, to)
    else grid.current?.querySelector<HTMLElement>(`[data-index="${to}"] > .tile`)?.focus()
  }
  return (
    <ul className="sort-grid" ref={grid} aria-label={label} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tile}px, 1fr))` }}>
      {items.map((item, i) => (
        <li key={keyOf(item)} data-index={i} data-dragged={dragged === keyOf(item)}>
          <div
            className="tile" role="button" tabIndex={0} aria-pressed={pressed?.(item)} title="Drag to reorder"
            onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); hold.current = { key: keyOf(item), x: e.clientX, y: e.clientY, moved: false } } }}
            onPointerMove={move} onPointerUp={(e) => release(item, i, e)} onPointerCancel={() => { hold.current = null; setDragged(null) }} onKeyDown={(e) => key(item, i, e)}
          >
            <span className="sr-only">{nameOf(item, i)}</span>
            {children(item, i)}
          </div>
          {onRemove && <button className="icon-btn" aria-label={`Remove ${nameOf(item, i)}`} title="Remove from the list" onClick={() => onRemove(item)}><Icon path={GLYPH.close} size={14} /></button>}
        </li>
      ))}
    </ul>
  )
}
export const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
