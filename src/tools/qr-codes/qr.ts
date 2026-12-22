import QR from 'qrcode'
export type Content = { kind: 'text'; text: string } | { kind: 'wifi'; name: string; password: string; hidden: boolean } | { kind: 'contact'; name: string; phone: string; email: string; site: string }
export type Level = 'L' | 'M' | 'Q' | 'H'
const wifi = (t: string): string => t.replace(/([\\;,:"])/g, '\\$1')
const card = (t: string): string => t.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n')

export function textOf(c: Content): string {
  if (c.kind === 'text') return c.text
  if (c.kind === 'wifi') return c.name ? `WIFI:T:${c.password ? 'WPA' : 'nopass'};S:${wifi(c.name)};${c.password ? `P:${wifi(c.password)};` : ''}${c.hidden ? 'H:true;' : ''};` : ''
  return c.name.trim() ? ['BEGIN:VCARD', 'VERSION:3.0', `N:${card(c.name.trim().split(/\s+/).at(-1)!)};${card(c.name.trim().split(/\s+/).slice(0, -1).join(' '))};;;`, `FN:${card(c.name.trim())}`, ...(c.phone.trim() ? [`TEL:${card(c.phone.trim())}`] : []), ...(c.email.trim() ? [`EMAIL:${card(c.email.trim())}`] : []), ...(c.site.trim() ? [`URL:${card(c.site.trim())}`] : []), 'END:VCARD'].join('\n') : ''
}
export interface Matrix { size: number; path: string; version: number }
/** The dark squares as one drawing, or null when there is too much to fit. */
export function matrix(text: string, level: Level): Matrix | null {
  if (!text) return null
  try {
    const q = QR.create([{ data: new TextEncoder().encode(text), mode: 'byte' }], { errorCorrectionLevel: level })
    const { size, data } = q.modules
    let path = ''
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) { let w = 1; while (x + w < size && data[y * size + x + w]) w++; path += `M${x} ${y}h${w}v1h-${w}z`; x += w }
    return { size, path, version: q.version }
  } catch { return null }
}
/** Four empty squares around the code are part of the standard, and readers need them. */
export const QUIET = 4
export const svg = (m: Matrix, dark: string, light: string | null, pixels: number): string => { const n = m.size + QUIET * 2; return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="${-QUIET} ${-QUIET} ${n} ${n}" shape-rendering="crispEdges">${light ? `<rect x="${-QUIET}" y="${-QUIET}" width="${n}" height="${n}" fill="${light}"/>` : ''}<path d="${m.path}" fill="${dark}"/></svg>` }
