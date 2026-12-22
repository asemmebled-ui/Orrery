import { contrast, luminance, rgbOf } from '../../shared/contrast'
export { contrast, luminance, rgbOf }
export type RGB = [number, number, number]
export const hexOf = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
const toLinear = (v: number): number => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const toGamma = (c: number): number => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055)

export function toHsl([r, g, b]: RGB): RGB {
  const [x, y, z] = [r / 255, g / 255, b / 255]
  const [max, min] = [Math.max(x, y, z), Math.min(x, y, z)]
  const d = max - min
  const l = (max + min) / 2
  const h = !d ? 0 : max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4
  return [h * 60, d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l * 100]
}
export function fromHsl([h, s, l]: RGB): RGB { const a = (s / 100) * Math.min(l / 100, 1 - l / 100); const f = (n: number): number => { const k = (n + h / 30) % 12; return 255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }; return [f(0), f(8), f(4)] }
/** Björn Ottosson's OKLab, where equal steps look equal. Lightness 0 to 1, chroma, hue in degrees. */
export function toOklch(c: RGB): RGB {
  const [r, g, b] = c.map(toLinear) as RGB
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const [L, A, B] = [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
  const C = Math.hypot(A, B)
  return [L, C, C < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360]
}
function linearOf([L, C, H]: RGB): RGB {
  const [a, b] = [C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]
  const [l, m, s] = [(L + 0.3963377774 * a + 0.2158037573 * b) ** 3, (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, (L - 0.0894841775 * a - 1.291485548 * b) ** 3]
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
const shows = (c: RGB): boolean => linearOf(c).every((v) => v >= -1e-4 && v <= 1.0001)
/** Colours a screen cannot show are made paler until it can, keeping their hue and lightness. */
export function fromOklch([L, C, H]: RGB): RGB {
  let [low, high] = [0, C]
  if (!shows([L, C, H])) { for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (shows([L, mid, H])) low = mid; else high = mid } } else low = C
  return linearOf([L, low, H]).map(toGamma) as RGB
}
const r1 = (n: number, d = 1): string => String(Number(n.toFixed(d)))
export const forms = (hex: string): [string, string][] => { const c = rgbOf(hex); const [h, s, l] = toHsl(c); const [L, C, H] = toOklch(c); return [['HEX', hex.toUpperCase()], ['RGB', `rgb(${c.join(' ')})`], ['HSL', `hsl(${r1(h)} ${r1(s)}% ${r1(l)}%)`], ['OKLCH', `oklch(${r1(L * 100)}% ${r1(C, 4)} ${r1(H)})`]] }

/** Reads #abc, abcdef, rgb(…), hsl(…) and oklch(…). */
export function read(text: string): string | null {
  const t = text.trim().toLowerCase()
  const h = /^#?([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(t)?.[1]
  if (h) return `#${h.length === 3 ? [...h].map((c) => c + c).join('') : h}`
  const m = /^(rgb|hsl|oklch)a?\(([^)]*)\)$/.exec(t)
  const parts = m?.[2]!.split(/[\s,/]+/).filter(Boolean)
  const v = parts?.slice(0, 3).map((p, i) => (p === 'none' ? 0 : parseFloat(p) * (p.endsWith('%') && m![1] === 'rgb' ? 2.55 : p.endsWith('%') && m![1] === 'oklch' ? (i === 0 ? 0.01 : 0.004) : 1))) as RGB | undefined
  if (!m || v?.length !== 3 || v.some((x) => !Number.isFinite(x))) return null
  return hexOf(m[1] === 'rgb' ? v : m[1] === 'hsl' ? fromHsl([((v[0] % 360) + 360) % 360, Math.min(100, Math.max(0, v[1])), Math.min(100, Math.max(0, v[2]))]) : fromOklch(v))
}
/** Eleven steps from pale to dark, with the colour itself at its own place. */
export function shades(hex: string): string[] {
  const [L, C, H] = toOklch(rgbOf(hex))
  const steps = [0.97, 0.93, 0.87, 0.79, 0.71, 0.62, 0.53, 0.45, 0.37, 0.29, 0.21]
  const near = steps.reduce((b, s, i) => (Math.abs(s - L) < Math.abs(steps[b]! - L) ? i : b), 0)
  return steps.map((s, i) => (i === near ? hex : hexOf(fromOklch([s, C * (1 - Math.abs(s - 0.6) * 0.9), H]))))
}
export const HARMONIES = [['Opposite', [180]], ['Neighbours', [-30, 30]], ['Three', [120, 240]], ['Split', [150, 210]], ['Four', [90, 180, 270]]] as const
export const harmony = (hex: string, turns: readonly number[]): string[] => { const [L, C, H] = toOklch(rgbOf(hex)); return [hex, ...turns.map((t) => hexOf(fromOklch([L, C, (H + t + 360) % 360])))] }
/** The nearest shade of the text colour that is easy enough to read. */
export function fix(text: string, behind: string, goal: number): string | null {
  if (contrast(text, behind) >= goal) return text
  const [L, C, H] = toOklch(rgbOf(text))
  const tries = [-1, 1].flatMap((way) => { for (let l = L; l >= 0 && l <= 1; l += way * 0.005) { const h = hexOf(fromOklch([l, C, H])); if (contrast(h, behind) >= goal) return [{ h, far: Math.abs(l - L) }] } const end = way < 0 ? '#000000' : '#ffffff'; return contrast(end, behind) >= goal ? [{ h: end, far: 1 }] : [] })
  return tries.sort((a, b) => a.far - b.far)[0]?.h ?? null
}
/** Colours nearer than this look the same at a glance. */
const CLOSE = 0.002
/** The main colours of a picture: similar pixels are gathered in OKLab, so the groups match what eyes see. */
export function palette(pixels: Uint8Array | Uint8ClampedArray, count: number): { hex: string; share: number }[] {
  const pts: RGB[] = []
  for (let i = 0; i + 3 < pixels.length; i += 4) if (pixels[i + 3]! > 127) { const [L, C, H] = toOklch([pixels[i]!, pixels[i + 1]!, pixels[i + 2]!]); pts.push([L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]) }
  if (!pts.length) return []
  const far = (a: RGB, b: RGB): number => (a[0] - b[0]) ** 2 + 2.5 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
  // Each new centre is the point least like those already chosen, weighed so one stray pixel does not win.
  const buckets = new Map<string, { sum: RGB; n: number }>()
  for (const p of pts) { const k = p.map((v) => Math.round(v * 24)).join(); const b = buckets.get(k) ?? { sum: [0, 0, 0], n: 0 }; b.sum = [b.sum[0] + p[0], b.sum[1] + p[1], b.sum[2] + p[2]]; b.n++; buckets.set(k, b) }
  const blobs = [...buckets.values()].map((b) => ({ at: b.sum.map((v) => v / b.n) as RGB, n: b.n })).sort((a, b) => b.n - a.n)
  const centres: RGB[] = [blobs[0]!.at]
  while (centres.length < Math.min(count, blobs.length)) { const best = blobs.reduce((x, b) => { const gap = Math.min(...centres.map((c) => far(b.at, c))); const s = gap < CLOSE ? 0 : gap * Math.sqrt(b.n); return s > x.s ? { s, b } : x }, { s: 0, b: blobs[0]! }); if (!best.s) break; centres.push(best.b.at) }
  let groups: { sum: RGB; n: number }[] = []
  for (let round = 0; round < 12; round++) {
    groups = centres.map(() => ({ sum: [0, 0, 0], n: 0 }))
    for (const b of blobs) { let k = 0; for (let i = 1; i < centres.length; i++) if (far(b.at, centres[i]!) < far(b.at, centres[k]!)) k = i; const g = groups[k]!; g.n += b.n; g.sum = [g.sum[0] + b.at[0] * b.n, g.sum[1] + b.at[1] * b.n, g.sum[2] + b.at[2] * b.n] }
    groups.forEach((g, i) => { if (g.n) centres[i] = g.sum.map((v) => v / g.n) as RGB })
  }
  return groups.map((g, i) => ({ hex: hexOf(fromOklch([centres[i]![0], Math.hypot(centres[i]![1], centres[i]![2]), ((Math.atan2(centres[i]![2], centres[i]![1]) * 180) / Math.PI + 360) % 360])), share: g.n / pts.length })).sort((a, b) => b.share - a.share)
    // Soft edges between two shapes make thin lines of in-between colours, which nobody would call a main colour.
    .filter((g, i) => i === 0 || g.share >= 0.015)
}
