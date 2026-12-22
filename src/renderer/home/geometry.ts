import type { Placed } from '../lib/registry'

export interface Sky { w: number; h: number; k: number }
export const CHART = { w: 1280, h: 640 }

export const skyFor = (w: number, h: number): Sky => ({ w, h, k: Math.min(1.5, Math.max(0.78, Math.min(w / CHART.w, h / CHART.h))) })

export const centreOf = (sky: Sky, at: readonly [number, number]): [number, number] => [(at[0] / CHART.w) * sky.w, (at[1] / CHART.h) * sky.h]

export function positionOf(sky: Sky, p: Placed): [number, number] {
  const [cx, cy] = centreOf(sky, p.category.at)
  return [cx + p.point[0] * sky.k, cy + p.point[1] * sky.k]
}

/** The closest star in the direction of an arrow key, so the chart can be walked without a mouse. */
export function neighbour(sky: Sky, all: readonly Placed[], fromId: string, key: string): Placed | null {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
  const from = all.find((p) => p.tool.id === fromId)
  if (!dir || !from) return null
  const [x, y] = positionOf(sky, from)
  let best: Placed | null = null
  let bestCost = Infinity
  for (const p of all) {
    if (p === from) continue
    const [px, py] = positionOf(sky, p)
    const along = (px - x) * dir[0]! + (py - y) * dir[1]!
    const across = Math.abs((px - x) * dir[1]!) + Math.abs((py - y) * dir[0]!)
    if (along <= 2 || across > along * 2.5) continue
    const cost = along + across * 2
    if (cost < bestCost) [best, bestCost] = [p, cost]
  }
  return best
}

/** Small repeatable random source, so the background is the same every time. */
export function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Stippled background stars, thicker along a band like the Milky Way on an engraved chart. */
export function dust(sky: Sky, count: number, seed: number, banded: boolean): string {
  const rnd = seeded(seed)
  let d = ''
  for (let i = 0; i < count; i++) {
    const x = rnd() * sky.w
    const spread = (rnd() + rnd() + rnd() - 1.5) * sky.h * 0.3
    const y = banded ? sky.h * (0.5 - 0.34 * Math.sin((x / sky.w - 0.5) * 3.1)) + spread : rnd() * sky.h
    if (y > 22 && y < sky.h - 22 && x > 22 && x < sky.w - 22) d += `M${x.toFixed(1)} ${y.toFixed(1)}h.01`
  }
  return d
}
