import { z } from 'zod'

export const LAYOUTS = ['balanced', 'grid', 'feature', 'row', 'column'] as const
export const SHAPES = { auto: null, square: 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5 } as const
export type Shape = keyof typeof SHAPES
export const collageOptions = z.object({
  layout: z.enum(LAYOUTS),
  shape: z.enum(Object.keys(SHAPES) as [Shape, ...Shape[]]),
  columns: z.number().int().min(1).max(12).nullable(),
  /** The longer side of the result, in pixels. */
  size: z.number().int().min(200).max(12000),
  /** Shares of the longer side, in hundredths. */
  gap: z.number().min(0).max(10),
  margin: z.number().min(0).max(15),
  round: z.number().min(0).max(20),
  background: z.string().regex(/^#[0-9a-f]{6}$/i).nullable(),
  format: z.enum(['jpg', 'png', 'webp']),
  /** What part of each picture shows, in the order of the pictures. */
  views: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), zoom: z.number().min(1).max(5) })).max(60)
})
export type CollageOptions = z.infer<typeof collageOptions>
export type View = CollageOptions['views'][number]
export const CENTRE: View = { x: 0.5, y: 0.5, zoom: 1 }
export const MOST = 60
export interface Size { width: number; height: number }
export interface Cell { x: number; y: number; w: number; h: number }
export interface Plan extends Size { cells: Cell[]; radius: number }
type Settings = Pick<CollageOptions, 'layout' | 'shape' | 'columns' | 'size' | 'gap' | 'margin' | 'round'>

/** Splits pictures into rows, in order, so that every row is about as full as the others. */
function split(ratios: number[], rows: number): number[][] {
  const n = ratios.length
  const sums = [0]
  for (const r of ratios) sums.push(sums.at(-1)! + r)
  const goal = sums[n]! / rows
  let best = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : Infinity))
  const from: number[][] = []
  for (let row = 1; row <= rows; row++) {
    const next = Array.from({ length: n + 1 }, () => Infinity)
    const back = Array.from({ length: n + 1 }, () => 0)
    for (let end = row; end <= n; end++) for (let start = row - 1; start < end; start++) {
      const cost = best[start]! + (sums[end]! - sums[start]! - goal) ** 2
      if (cost < next[end]!) { next[end] = cost; back[end] = start }
    }
    best = next
    from.push(back)
  }
  const out: number[][] = []
  for (let row = rows, end = n; row > 0; row--) { const start = from[row - 1]![end]!; out.unshift(Array.from({ length: end - start }, (_, i) => start + i)); end = start }
  return out
}

/** Rows of pictures at their own shape. Heights are only changed when the page has a fixed shape. */
function balanced(ratios: number[], w: number, h: number | null, gap: number): { cells: Cell[]; height: number } {
  let pick: { rows: number[][]; tall: number[]; total: number; miss: number } | null = null
  for (let r = 1; r <= Math.min(ratios.length, 24); r++) {
    const rows = split(ratios, r)
    const tall = rows.map((row) => Math.max(1, w - gap * (row.length - 1)) / row.reduce((s, i) => s + ratios[i]!, 0))
    const total = tall.reduce((a, b) => a + b, 0)
    const miss = Math.abs(Math.log((total + gap * (r - 1)) / (h ?? w * 0.8)))
    if (!pick || miss < pick.miss) pick = { rows, tall, total, miss }
  }
  const p = pick!
  const k = h === null ? 1 : Math.max(1, h - gap * (p.rows.length - 1)) / p.total
  const cells: Cell[] = []
  let y = 0
  p.rows.forEach((row, r) => {
    let x = 0
    for (const i of row) { const cw = ratios[i]! * p.tall[r]!; cells[i] = { x, y, w: cw, h: p.tall[r]! * k }; x += cw + gap }
    y += p.tall[r]! * k + gap
  })
  return { cells, height: y - gap }
}

/** Even cells. A short last row is stretched, so there is never a hole. */
function grid(ratios: number[], w: number, h: number, gap: number, columns: number | null): Cell[] {
  const n = ratios.length
  const mean = Math.exp(ratios.reduce((s, r) => s + Math.log(r), 0) / n)
  let cols = Math.min(columns ?? 1, n)
  if (columns === null) {
    let least = Infinity
    for (let c = 1; c <= n; c++) {
      const rows = Math.ceil(n / c)
      const cell = Math.max(0.01, (w - gap * (c - 1)) / c) / Math.max(0.01, (h - gap * (rows - 1)) / rows)
      const miss = Math.abs(Math.log(cell / mean)) + (rows * c - n) * 0.12
      if (miss < least) { least = miss; cols = c }
    }
  }
  const rows = Math.ceil(n / cols)
  const ch = (h - gap * (rows - 1)) / rows
  return ratios.map((_, i) => {
    const row = Math.floor(i / cols)
    const inRow = row === rows - 1 ? n - row * cols : cols
    const cw = (w - gap * (inRow - 1)) / inRow
    return { x: (i % cols) * (cw + gap), y: row * (ch + gap), w: cw, h: ch }
  })
}

/** Works out where every picture goes. The preview and the saved file both use this. */
export function arrange(sizes: Size[], o: Settings): Plan {
  const ratios = sizes.map((s) => Math.min(20, Math.max(0.05, s.width / s.height)))
  const n = ratios.length
  const fixed = SHAPES[o.shape]
  const BASE = 1000
  const W = fixed === null || fixed >= 1 ? BASE : BASE * fixed
  const [gap, margin] = [o.gap * 10, o.margin * 10]
  const w = Math.max(10, W - margin * 2)
  let H = fixed === null ? null : W / fixed
  let h = H === null ? null : Math.max(10, H - margin * 2)
  let cells: Cell[]
  if (!n) cells = []
  else if (o.layout === 'balanced') { const b = balanced(ratios, w, h, gap); cells = b.cells; h = b.height }
  else if (o.layout === 'row') {
    const free = Math.max(1, w - gap * (n - 1))
    const sum = ratios.reduce((a, b) => a + b, 0)
    h ??= free / sum
    let x = 0
    cells = ratios.map((r) => { const cw = (free * r) / sum; const c = { x, y: 0, w: cw, h: h! }; x += cw + gap; return c })
  } else if (o.layout === 'column') {
    const sum = ratios.reduce((a, r) => a + 1 / r, 0)
    const free = h === null ? w * sum : Math.max(1, h - gap * (n - 1))
    h ??= free + gap * (n - 1)
    let y = 0
    cells = ratios.map((r) => { const ch = free / r / sum; const c = { x: 0, y, w, h: ch }; y += ch + gap; return c })
  } else if (o.layout === 'grid') {
    if (h === null) {
      const cols = o.columns ?? Math.ceil(Math.sqrt(n))
      const c = Math.min(cols, n)
      const mean = Math.exp(ratios.reduce((s, r) => s + Math.log(r), 0) / n)
      const rows = Math.ceil(n / c)
      h = (((w - gap * (c - 1)) / c) / mean) * rows + gap * (rows - 1)
      cells = grid(ratios, w, h, gap, c)
    } else cells = grid(ratios, w, h, gap, o.columns)
  } else {
    h ??= w * 0.75
    if (n === 1) cells = [{ x: 0, y: 0, w, h }]
    else {
      // The large picture sits beside the rest on a wide page, and above them on a tall one.
      const wide = w >= h
      const share = n <= 4 ? 2 / 3 : 0.6
      const big = (wide ? w : h) * share - gap / 2
      const rest = wide ? grid(ratios.slice(1), w - big - gap, h, gap, n <= 4 ? 1 : null) : grid(ratios.slice(1), w, h - big - gap, gap, n <= 4 ? n - 1 : null)
      cells = [wide ? { x: 0, y: 0, w: big, h } : { x: 0, y: 0, w, h: big }, ...rest.map((c) => (wide ? { ...c, x: c.x + big + gap } : { ...c, y: c.y + big + gap }))]
    }
  }
  H ??= (h ?? w) + margin * 2
  const k = o.size / Math.max(W, H)
  return {
    width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)), radius: o.round * 10 * k,
    // Edges are rounded, not widths, so neighbours always meet.
    cells: cells.map((c) => {
      const [x, y] = [Math.round((c.x + margin) * k), Math.round((c.y + margin) * k)]
      return { x, y, w: Math.max(1, Math.round((c.x + c.w + margin) * k) - x), h: Math.max(1, Math.round((c.y + c.h + margin) * k) - y) }
    })
  }
}

/** The part of a picture that fills a cell. */
export function shown(size: Size, cell: Size, v: View): Cell {
  const scale = Math.max(cell.width / size.width, cell.height / size.height) * v.zoom
  const [w, h] = [cell.width / scale, cell.height / scale]
  return { x: (size.width - w) * v.x, y: (size.height - h) * v.y, w, h }
}
