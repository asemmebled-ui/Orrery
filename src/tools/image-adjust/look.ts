import { z } from 'zod'

const part = z.number().min(-100).max(100)
const curve = z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(2).max(16)
export const lookSchema = z.object({
  brightness: part, contrast: part, saturation: part, warmth: part, sharpen: z.number().min(0).max(100), fade: z.number().min(0).max(100), sepia: z.number().min(0).max(100), vignette: part,
  curves: z.object({ all: curve, red: curve, green: curve, blue: curve })
})
export type Look = z.infer<typeof lookSchema>
export type Point = [number, number]
export type Channel = keyof Look['curves']
const FLAT: Point[] = [[0, 0], [1, 1]]
export const PLAIN: Look = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpen: 0, fade: 0, sepia: 0, vignette: 0, curves: { all: FLAT, red: FLAT, green: FLAT, blue: FLAT } }
export const LOOKS: readonly (readonly [string, Partial<Look>])[] = [
  ['Plain', {}], ['Vivid', { saturation: 32, contrast: 18, sharpen: 20 }], ['Soft', { contrast: -18, fade: 22, warmth: 8 }], ['Golden', { warmth: 38, saturation: 10, brightness: 6 }],
  ['Cold', { warmth: -34, contrast: 10 }], ['Film', { fade: 40, contrast: 14, saturation: -14, vignette: 24, curves: { ...PLAIN.curves, blue: [[0, 0.07], [1, 0.93]] } }],
  ['Mono', { saturation: -100, contrast: 12 }], ['Noir', { saturation: -100, contrast: 55, vignette: 45, brightness: -6 }], ['Sepia', { sepia: 85, fade: 15 }]
]

/** A smooth curve through the points that never overshoots them, as 256 steps. */
export function curveTable(points: Point[]): Float32Array {
  const p = [...points].sort((a, b) => a[0] - b[0]).filter((q, i, all) => i === 0 || q[0] - all[i - 1]![0] > 1e-4)
  const n = p.length
  const out = new Float32Array(256)
  if (n < 2) return out.fill(p[0]?.[1] ?? 0)
  const slope = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (q[0] - p[i]![0]))
  const m = p.map((_, i) => (i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]! : slope[i - 1]! * slope[i]! <= 0 ? 0 : (slope[i - 1]! + slope[i]!) / 2))
  slope.forEach((s, i) => {
    if (s === 0) { m[i] = 0; m[i + 1] = 0; return }
    const [a, b] = [m[i]! / s, m[i + 1]! / s]
    const h = a * a + b * b
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * s; m[i + 1] = t * b * s }
  })
  let k = 0
  for (let i = 0; i < 256; i++) {
    const x = i / 255
    if (x <= p[0]![0]) { out[i] = p[0]![1]; continue }
    if (x >= p[n - 1]![0]) { out[i] = p[n - 1]![1]; continue }
    while (x > p[k + 1]![0]) k++
    const [a, b] = [p[k]!, p[k + 1]!]
    const w = b[0] - a[0]
    const t = (x - a[0]) / w
    const [t2, t3] = [t * t, t * t * t]
    out[i] = (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * w * m[k]! + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * w * m[k + 1]!
  }
  return out
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

function tables(o: Look): [Float32Array, Float32Array, Float32Array] {
  const all = curveTable(o.curves.all)
  const gamma = 2 ** (-o.brightness / 80)
  const c = o.contrast / 100
  const p = 1 + c * 1.6
  const fade = o.fade / 100
  const one = (own: Float32Array, gain: number): Float32Array => {
    const out = new Float32Array(256)
    for (let i = 0; i < 256; i++) {
      let v = clamp((i / 255) ** gamma * gain)
      v = c >= 0 ? (v < 0.5 ? 0.5 * (2 * v) ** p : 1 - 0.5 * (2 * (1 - v)) ** p) : 0.5 + (v - 0.5) * (1 + c * 0.85)
      v = own[Math.round(clamp(all[Math.round(v * 255)]!) * 255)]!
      out[i] = clamp(v * (1 - fade * 0.3) + fade * 0.14) * 255
    }
    return out
  }
  const warm = (o.warmth / 100) * 0.2
  return [one(curveTable(o.curves.red), 1 + warm), one(curveTable(o.curves.green), 1 + warm * 0.15), one(curveTable(o.curves.blue), 1 - warm)]
}

/**
 * Changes RGBA pixels in place. The preview and the saved picture both come from this one function,
 * so they match at any size.
 */
export function applyLook(data: Uint8Array | Uint8ClampedArray, width: number, height: number, o: Look): void {
  const [tr, tg, tb] = tables(o)
  const s = o.saturation / 100
  const sat = s < 0 ? 1 + s : 1 + s * 1.3
  const sepia = o.sepia / 100
  const vig = o.vignette / 100
  const [cx, cy] = [(width - 1) / 2, (height - 1) / 2]
  const far = cx * cx + cy * cy || 1
  const put = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : v + 0.5)
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      let [r, g, b] = [tr[data[i]!]!, tg[data[i + 1]!]!, tb[data[i + 2]!]!]
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      if (sat !== 1) { r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat }
      if (sepia) { r += (l * 1.08 + 10 - r) * sepia; g += (l * 0.93 + 4 - g) * sepia; b += (l * 0.74 - b) * sepia }
      if (vig) {
        const d = ((x - cx) ** 2 + (y - cy) ** 2) / far
        const k = d * d * (3 - 2 * d)
        if (vig > 0) { const m = 1 - vig * 0.8 * k; r *= m; g *= m; b *= m } else { const m = -vig * 0.8 * k; r += (255 - r) * m; g += (255 - g) * m; b += (255 - b) * m }
      }
      data[i] = put(r); data[i + 1] = put(g); data[i + 2] = put(b)
    }
  }
  if (o.sharpen) sharpen(data, width, height, (o.sharpen / 100) * 1.8)
}

/** Unsharp mask on brightness only, so colours do not fringe. */
function sharpen(data: Uint8Array | Uint8ClampedArray, w: number, h: number, amount: number): void {
  const sigma = Math.max(0.6, Math.max(w, h) / 2200)
  const reach = Math.ceil(sigma * 2.5)
  const kernel = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)))
  const sum = kernel.reduce((a, b) => a + b, 0)
  const k = Float32Array.from(kernel, (v) => v / sum)
  const light = new Float32Array(w * h)
  for (let i = 0, j = 0; i < light.length; i++, j += 4) light[i] = 0.2126 * data[j]! + 0.7152 * data[j + 1]! + 0.0722 * data[j + 2]!
  const across = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0
    for (let n = -reach; n <= reach; n++) { const q = x + n; v += light[y * w + (q < 0 ? 0 : q >= w ? w - 1 : q)]! * k[n + reach]! }
    across[y * w + x] = v
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0
    for (let n = -reach; n <= reach; n++) { const q = y + n; v += across[(q < 0 ? 0 : q >= h ? h - 1 : q) * w + x]! * k[n + reach]! }
    const j = (y * w + x) * 4
    const more = (light[y * w + x]! - v) * amount
    for (let c = 0; c < 3; c++) { const t = data[j + c]! + more; data[j + c] = t <= 0 ? 0 : t >= 255 ? 255 : t + 0.5 }
  }
}
