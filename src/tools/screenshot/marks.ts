export type Tool = 'arrow' | 'box' | 'pen' | 'light' | 'text' | 'blur' | 'cover'
export interface Point { x: number; y: number }
export interface Mark { id: number; tool: Tool; colour: string; /** Line width in picture pixels. Text uses it for its size. */ width: number; points: Point[]; text?: string }
export const boxOf = (m: Mark): { x: number; y: number; w: number; h: number } => { const xs = m.points.map((p) => p.x); const ys = m.points.map((p) => p.y); const [x, y] = [Math.min(...xs), Math.min(...ys)]; return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } }
export const FONT = "'Atkinson Hyperlegible Next Variable', 'Segoe UI', 'Yu Gothic UI', sans-serif"
export const textSize = (width: number): number => width * 7
/** Large enough that letters are gone, not just softened: at least a quarter of the height of the area, and never small. */
export const blockSize = (h: number): number => Math.max(14, Math.round(h / 4))
/** Too small to have been meant. */
export const isReal = (m: Mark): boolean => { if (m.tool === 'text') return Boolean(m.text?.trim()); const b = boxOf(m); return m.tool === 'pen' || m.tool === 'light' ? m.points.length > 1 : m.tool === 'arrow' ? Math.hypot(b.w, b.h) > 6 : b.w > 4 && b.h > 4 }

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** Draws one mark in the picture's own pixels. The window and the saved file both use this, so they always agree. */
export function draw(g: Ctx, m: Mark, picture: CanvasImageSource): void {
  const b = boxOf(m)
  g.save()
  g.strokeStyle = g.fillStyle = m.colour
  g.lineWidth = m.width
  g.lineCap = g.lineJoin = 'round'
  if (m.tool === 'cover') g.fillRect(b.x, b.y, b.w, b.h)
  else if (m.tool === 'blur' && b.w >= 1 && b.h >= 1) {
    const size = blockSize(b.h)
    const [cols, rows] = [Math.max(1, Math.ceil(b.w / size)), Math.max(1, Math.ceil(b.h / size))]
    const small = new OffscreenCanvas(cols, rows)
    const s = small.getContext('2d')!
    s.imageSmoothingEnabled = true
    s.imageSmoothingQuality = 'high'
    s.drawImage(picture, b.x, b.y, b.w, b.h, 0, 0, cols, rows)
    g.imageSmoothingEnabled = false
    g.drawImage(small, 0, 0, cols, rows, b.x, b.y, b.w, b.h)
  } else if (m.tool === 'box') g.strokeRect(b.x, b.y, b.w, b.h)
  else if (m.tool === 'arrow') {
    const [a, z] = [m.points[0]!, m.points.at(-1)!]
    const turn = Math.atan2(z.y - a.y, z.x - a.x)
    const head = Math.min(m.width * 5, Math.hypot(z.x - a.x, z.y - a.y) * 0.6)
    const at = (r: number, way: number): [number, number] => [z.x - r * Math.cos(turn + way), z.y - r * Math.sin(turn + way)]
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(...at(head * 0.7, 0)); g.stroke()
    g.beginPath(); g.moveTo(z.x, z.y); g.lineTo(...at(head, 0.45)); g.lineTo(...at(head * 0.75, 0)); g.lineTo(...at(head, -0.45)); g.closePath(); g.fill()
  } else if (m.tool === 'pen' || m.tool === 'light') {
    if (m.tool === 'light') { g.globalAlpha = 0.42; g.globalCompositeOperation = 'multiply'; g.lineWidth = m.width * 5; g.lineCap = 'butt' }
    g.beginPath()
    m.points.forEach((p, i) => { const q = m.points[i + 1]; if (!i) g.moveTo(p.x, p.y); else if (q) g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2); else g.lineTo(p.x, p.y) })
    g.stroke()
  } else if (m.tool === 'text' && m.text) {
    const size = textSize(m.width)
    g.font = `600 ${size}px ${FONT}`
    g.textBaseline = 'top'
    g.lineWidth = Math.max(2, size * 0.16)
    // An edge that contrasts with the letters keeps them readable on anything.
    g.strokeStyle = light(m.colour) ? '#000000' : '#ffffff'
    m.text.split('\n').forEach((l, i) => { const [x, y] = [m.points[0]!.x, m.points[0]!.y + i * size * 1.25]; g.strokeText(l, x, y); g.fillText(l, x, y) })
  }
  g.restore()
}
export const light = (hex: string): boolean => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]; return r * 0.3 + g * 0.59 + b * 0.11 > 140 }
