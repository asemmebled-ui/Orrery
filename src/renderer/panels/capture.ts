import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/spline-sans-mono/wght.css'
import '../styles/tokens.css'
import '../styles/base.css'
import './panel.css'

interface Panel { picture(): Promise<{ url: string; theme: string } | null>; ready(): void; done(area: { x: number; y: number; w: number; h: number } | null): void }
const panel = (window as unknown as { panel: Panel }).panel
const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
const [shot, dim, area, size] = [at<HTMLImageElement>('shot'), at('dim'), at('area'), at('size')]
let from: { x: number; y: number } | null = null
let over = false
const finish = (a: Parameters<Panel['done']>[0]): void => { if (!over) { over = true; panel.done(a) } }
const boxTo = (e: PointerEvent): { x: number; y: number; w: number; h: number } => { const [x, y] = [Math.min(innerWidth, Math.max(0, e.clientX)), Math.min(innerHeight, Math.max(0, e.clientY))]; return { x: Math.min(x, from!.x), y: Math.min(y, from!.y), w: Math.abs(x - from!.x), h: Math.abs(y - from!.y) } }

addEventListener('pointerdown', (e) => { if (e.button === 2) return finish(null); from = { x: e.clientX, y: e.clientY }; document.body.setPointerCapture(e.pointerId) })
addEventListener('pointermove', (e) => {
  if (!from) return
  const b = boxTo(e)
  area.hidden = false
  dim.hidden = true
  Object.assign(area.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` })
  const k = shot.naturalWidth / innerWidth
  size.textContent = `${Math.round(b.w * k)} × ${Math.round(b.h * k)}`
  size.dataset['inside'] = String(b.y < 34)
})
addEventListener('pointerup', (e) => {
  if (!from) return
  const b = boxTo(e)
  from = null
  if (b.w >= 4 && b.h >= 4) return finish(b)
  // A slip of the hand is not a choice.
  area.hidden = true
  dim.hidden = false
})
addEventListener('contextmenu', (e) => e.preventDefault())
addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(null); if (e.key === 'Enter') finish({ x: 0, y: 0, w: innerWidth, h: innerHeight }) })
void panel.picture().then(async (p) => {
  if (!p) return finish(null)
  document.documentElement.dataset['theme'] = p.theme
  shot.src = p.url
  await shot.decode()
  panel.ready()
})
