import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Check, Segmented } from '../../renderer/components/controls'
import { useUi } from '../../renderer/lib/store'

export interface Seal { png: string; width: number; height: number }
const INKS = { black: '#15181d', blue: '#1b3f94' } as const
/** Fonts that come with Windows. */
const HANDS = [['Segoe Script', 'Script'], ['Ink Free', 'Ink'], ['Gabriola', 'Formal']] as const
const PAD = { width: 276, height: 118, by: 4 }

/** Cuts away the empty edges, so the signature sits exactly where it is placed. */
function trim(from: HTMLCanvasElement): Seal | null {
  const { width, height } = from
  const { data } = from.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height)
  let [l, t, r, b] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]! > 8) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y) }
  if (r < 0) return null
  const out = document.createElement('canvas')
  Object.assign(out, { width: r - l + 1, height: b - t + 1 })
  out.getContext('2d')!.drawImage(from, -l, -t)
  return { png: out.toDataURL('image/png'), width: out.width, height: out.height }
}

export function SignaturePad({ onSeal }: { onSeal: (s: Seal | null) => void }) {
  const [way, setWay] = useState<'draw' | 'type' | 'picture'>('draw')
  const [ink, setInk] = useState<keyof typeof INKS>('blue')
  const [strokes, setStrokes] = useState<[number, number][][]>([])
  const [name, setName] = useState('')
  const [hand, setHand] = useState<string>(HANDS[0][0])
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [clear, setClear] = useState(true)
  const pad = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const tell = useRef(onSeal)
  useEffect(() => { tell.current = onSeal })

  useEffect(() => {
    const c = document.createElement('canvas')
    const g = c.getContext('2d', { willReadFrequently: true })!
    if (way === 'draw') {
      Object.assign(c, { width: PAD.width * PAD.by, height: PAD.height * PAD.by })
      Object.assign(g, { strokeStyle: INKS[ink], fillStyle: INKS[ink], lineWidth: 2.4 * PAD.by, lineCap: 'round', lineJoin: 'round' })
      for (const s of strokes) {
        g.beginPath()
        g.moveTo(s[0]![0] * PAD.by, s[0]![1] * PAD.by)
        if (s.length === 1) g.lineTo(s[0]![0] * PAD.by + 0.1, s[0]![1] * PAD.by)
        for (let i = 1; i < s.length; i++) {
          const [a, b] = [s[i]!, s[i + 1] ?? s[i]!]
          g.quadraticCurveTo(a[0] * PAD.by, a[1] * PAD.by, ((a[0] + b[0]) / 2) * PAD.by, ((a[1] + b[1]) / 2) * PAD.by)
        }
        g.stroke()
      }
    } else if (way === 'type') {
      const font = `160px '${hand}', cursive`
      g.font = font
      Object.assign(c, { width: Math.min(4000, Math.ceil(g.measureText(name).width) + 240), height: 440 })
      Object.assign(g, { font, fillStyle: INKS[ink], textBaseline: 'middle' })
      g.fillText(name, 120, 220)
    } else if (picture) {
      const k = Math.min(1, 1400 / Math.max(picture.width, picture.height))
      Object.assign(c, { width: Math.max(1, Math.round(picture.width * k)), height: Math.max(1, Math.round(picture.height * k)) })
      g.drawImage(picture, 0, 0, c.width, c.height)
      if (clear) {
        // Paper turns clear, and ink keeps its soft edges.
        const image = g.getImageData(0, 0, c.width, c.height)
        const d = image.data
        for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3]! * Math.min(1, Math.max(0, (225 - (d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11)) / 70))
        g.putImageData(image, 0, 0)
      }
    }
    const seal = c.width && c.height ? trim(c) : null
    const view = pad.current
    if (view) {
      const v = view.getContext('2d')!
      v.clearRect(0, 0, view.width, view.height)
      if (way === 'draw') v.drawImage(c, 0, 0, view.width, view.height)
      else if (seal) {
        const k = Math.min((view.width - 24) / c.width, (view.height - 16) / c.height)
        v.drawImage(c, (view.width - c.width * k) / 2, (view.height - c.height * k) / 2, c.width * k, c.height * k)
      }
    }
    // Wait for the end of a stroke before handing the signature on.
    if (!drawing.current) tell.current(seal)
  }, [way, ink, strokes, name, hand, picture, clear])

  const at = (e: PointerEvent): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * PAD.width, ((e.clientY - r.top) / r.height) * PAD.height] }
  const choose = async (file: File | undefined): Promise<void> => {
    if (!file) return
    try { setPicture(await createImageBitmap(file)) } catch { useUi.getState().notify('That picture could not be read. Try a PNG or JPG.', 'error') }
  }
  return (
    <>
      <Segmented label="Make a signature" value={way} onChange={setWay} options={[['draw', 'Draw'], ['type', 'Type'], ['picture', 'Picture']]} />
      <canvas
        ref={pad} className="sign-pad" width={PAD.width * PAD.by} height={PAD.height * PAD.by} data-way={way} role="img" aria-label={way === 'draw' ? 'Draw your signature here with the mouse, a pen or a finger' : 'Your signature'}
        onPointerDown={(e) => { if (way !== 'draw' || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; const p = at(e); setStrokes((s) => [...s, [p]]) }}
        onPointerMove={(e) => { if (!drawing.current) return; const p = at(e); setStrokes((s) => [...s.slice(0, -1), [...s.at(-1)!, p]]) }}
        onPointerUp={() => { if (!drawing.current) return; drawing.current = false; setStrokes((s) => [...s]) }}
      />
      {way === 'type' && (
        <>
          <input className="input" aria-label="Your name" placeholder="Your name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <Segmented label="Handwriting" value={hand} onChange={setHand} options={HANDS} />
        </>
      )}
      {way === 'picture' && (
        <>
          <input className="file-input" type="file" accept="image/png,image/jpeg,image/webp,image/bmp" aria-label="Choose a picture of your signature" onChange={(e) => void choose(e.target.files?.[0])} />
          <Check checked={clear} onChange={setClear}>Make the paper clear</Check>
        </>
      )}
      {way !== 'picture' && <Segmented label="Ink" value={ink} onChange={setInk} options={[['blue', 'Blue ink'], ['black', 'Black ink']]} />}
      {way === 'draw' && <div><button className="btn quiet small" disabled={!strokes.length} onClick={() => setStrokes([])}>Clear</button></div>}
    </>
  )
}
