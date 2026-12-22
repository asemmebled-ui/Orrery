import { z } from 'zod'

/** A crop in pixels, measured from the centre of the turned picture. */
export interface Crop { cx: number; cy: number; w: number; h: number }
export interface Size { width: number; height: number }

/** Size after the quarter turns, before straightening. */
export const turned = (from: Size, quarter: number): Size => (quarter % 2 ? { width: from.height, height: from.width } : { width: from.width, height: from.height })

/** The box that holds the straightened picture. */
export function bounds(base: Size, angle: number): Size {
  const r = (Math.abs(angle) * Math.PI) / 180
  return { width: base.width * Math.cos(r) + base.height * Math.sin(r), height: base.width * Math.sin(r) + base.height * Math.cos(r) }
}

/** Turns a point into the straightened picture's own axes. */
function own(x: number, y: number, angle: number): [number, number] {
  const r = (-angle * Math.PI) / 180
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]
}

/** How far the crop reaches from its centre, along the picture's own axes. */
function reach(w: number, h: number, angle: number): [number, number] {
  const r = (Math.abs(angle) * Math.PI) / 180
  return [(w * Math.cos(r) + h * Math.sin(r)) / 2, (w * Math.sin(r) + h * Math.cos(r)) / 2]
}

export function inside(base: Size, angle: number, c: Crop): boolean {
  const [u, v] = own(c.cx, c.cy, angle)
  const [ru, rv] = reach(c.w, c.h, angle)
  return Math.abs(u) + ru <= base.width / 2 + 1e-6 && Math.abs(v) + rv <= base.height / 2 + 1e-6
}

/** Moves the crop back over the picture, shrinking it only when it cannot fit at all. */
export function fit(base: Size, angle: number, c: Crop): Crop {
  const [ru, rv] = reach(c.w, c.h, angle)
  const k = Math.min(1, base.width / 2 / ru, base.height / 2 / rv)
  const [u, v] = own(c.cx, c.cy, angle)
  const clamp = (n: number, limit: number): number => Math.min(limit, Math.max(-limit, n))
  const [cx, cy] = own(clamp(u, base.width / 2 - ru * k), clamp(v, base.height / 2 - rv * k), -angle)
  return { cx, cy, w: c.w * k, h: c.h * k }
}

/** The largest crop of this shape. Without a ratio, the picture's own shape. */
export const largest = (base: Size, angle: number, ratio: number | null): Crop => {
  const shape = ratio ?? base.width / base.height
  return fit(base, angle, { cx: 0, cy: 0, w: shape * 1e6, h: 1e6 })
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** Drags one edge or corner by dx, dy. The opposite side stays put and nothing leaves the picture. */
export function pull(base: Size, angle: number, from: Crop, handle: Handle, dx: number, dy: number, ratio: number | null, min = 8): Crop {
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  let w = Math.max(min, from.w + sx * dx)
  let h = Math.max(min, from.h + sy * dy)
  if (ratio) {
    if (sx && sy) w = Math.max(w, h * ratio)
    else if (sy) w = h * ratio
    h = w / ratio
  }
  const goal: Crop = { w, h, cx: from.cx + (sx * (w - from.w)) / 2, cy: from.cy + (sy * (h - from.h)) / 2 }
  if (inside(base, angle, goal)) return goal
  // The allowed area has no dents, so the furthest valid point between start and goal is the edge.
  let [low, high] = [0, 1]
  const between = (t: number): Crop => ({ w: from.w + (goal.w - from.w) * t, h: from.h + (goal.h - from.h) * t, cx: from.cx + (goal.cx - from.cx) * t, cy: from.cy + (goal.cy - from.cy) * t })
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2
    if (inside(base, angle, between(mid))) low = mid
    else high = mid
  }
  return between(low)
}

/** Whole pixels inside the straightened picture's box. */
export function pixels(box: Size, c: Crop): { left: number; top: number; width: number; height: number } {
  const [W, H] = [Math.round(box.width), Math.round(box.height)]
  const width = Math.max(1, Math.min(W, Math.round(c.w)))
  const height = Math.max(1, Math.min(H, Math.round(c.h)))
  return { width, height, left: Math.min(W - width, Math.max(0, Math.round(W / 2 + c.cx - c.w / 2))), top: Math.min(H - height, Math.max(0, Math.round(H / 2 + c.cy - c.h / 2))) }
}

/** Whole pixels from the top left, as programs want them. */
export const area = z.object({ left: z.number().int().min(0), top: z.number().int().min(0), width: z.number().int().min(2), height: z.number().int().min(2) })
export type Area = z.infer<typeof area>
