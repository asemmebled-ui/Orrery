export interface Node { n: string; s: number; /** Files inside, or 1 for a file. */ f: number; /** Folders have a list, files do not. */ c?: Node[]; /** Many small things put together. */ rest?: boolean }
export interface Box { node: Node; x: number; y: number; w: number; h: number }

/** Lays sizes out as rectangles that stay as close to square as they can. The classic "squarified" treemap. */
export function treemap(nodes: Node[], width: number, height: number): Box[] {
  const items = nodes.filter((n) => n.s > 0).sort((a, b) => b.s - a.s)
  const total = items.reduce((n, i) => n + i.s, 0)
  if (!total || width <= 0 || height <= 0) return []
  const k = (width * height) / total
  const out: Box[] = []
  let [x, y, w, h] = [0, 0, width, height]
  let i = 0
  const worst = (sum: number, big: number, small: number, side: number): number => Math.max((side * side * big) / (sum * sum), (sum * sum) / (side * side * small))
  while (i < items.length) {
    const side = Math.min(w, h)
    let sum = items[i]!.s * k
    const big = sum
    let j = i + 1
    while (j < items.length) {
      const a = items[j]!.s * k
      if (worst(sum + a, big, a, side) > worst(sum, big, items[j - 1]!.s * k, side)) break
      sum += a
      j++
    }
    const thick = Math.min(w > h ? w : h, sum / side)
    let at = 0
    for (let m = i; m < j; m++) {
      const long = (items[m]!.s * k) / thick
      out.push(w > h ? { node: items[m]!, x, y: y + at, w: thick, h: long } : { node: items[m]!, x: x + at, y, w: long, h: thick })
      at += long
    }
    if (w > h) { x += thick; w -= thick } else { y += thick; h -= thick }
    i = j
  }
  return out
}
export const find = (root: Node, names: readonly string[]): Node | null => names.reduce<Node | null>((n, name) => n?.c?.find((c) => c.n === name && c.c) ?? null, root)
