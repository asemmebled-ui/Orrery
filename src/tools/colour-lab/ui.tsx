import { useState } from 'react'
import { Field, Slider } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PictureFit } from '../../renderer/components/Picture'
import { FileStrip, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import { contrast, fix, forms, fromOklch, HARMONIES, harmony, hexOf, luminance, palette, read, rgbOf, shades, toOklch } from './colour'
import tool from './manifest'

declare global { interface Window { EyeDropper?: new () => { open(o?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> } } }
type Found = { of: string; list: { hex: string; share: number }[] }
const FIRST: string[] = []

export default function ColourLab() {
  const { files } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [hex, setHex] = useDraft('colour:hex', '#d9a441')
  const [behind, setBehind] = useDraft('colour:behind', '#0f1d33')
  const [kept, setKept] = useDraft<string[]>('colour:kept', FIRST)
  const [typed, setTyped] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const shown = usePreview('image-converter', current)
  const choose = (c: string): void => { setHex(c); setTyped(null) }
  const pick = async (): Promise<void> => {
    if (!window.EyeDropper) return useUi.getState().notify('The picker is not available here.', 'error')
    try { const c = read((await new window.EyeDropper().open()).sRGBHex); if (c) { choose(c); setKept((k) => [c, ...k.filter((x) => x !== c)].slice(0, 24)) } } catch { /* The person pressed Escape. */ }
  }
  const [L, C, H] = toOklch(rgbOf(hex))
  const set = (l: number, c: number, h: number): void => choose(hexOf(fromOklch([l, c, h])))
  const ratio = contrast(hex, behind)
  const better = fix(hex, behind, 4.5)
  const measure = (img: HTMLImageElement, path: string): void => {
    const k = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = new OffscreenCanvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)))
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0, c.width, c.height)
    setFound({ of: path, list: palette(g.getImageData(0, 0, c.width, c.height).data, 7) })
  }
  const Chip = ({ c, label }: { c: string; label?: string }) => <button className="chip-colour" style={{ background: c, color: luminance(c) > 0.2 ? 'var(--label-dark)' : 'var(--label-light)' }} title={`${c.toUpperCase()}. Click to use it`} aria-label={`Use ${c}`} data-on={c === hex} onClick={() => choose(c)}>{label ?? c.toUpperCase()}</button>
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={{ label: 'Pick from the screen', run: () => void pick() }}
      settings={
        <>
          <div className="swatch" style={{ background: hex }}><input type="color" aria-label="Choose a colour" value={hex} onChange={(e) => choose(e.target.value)} /></div>
          <Field label="Colour" hint="Takes HEX, RGB, HSL and OKLCH.">{(id) => <input id={id} className="input mono" spellCheck={false} value={typed ?? hex.toUpperCase()} aria-invalid={typed !== null && !read(typed)} onChange={(e) => { setTyped(e.target.value); const c = read(e.target.value); if (c) setHex(c) }} onBlur={() => setTyped(null)} />}</Field>
          <dl className="facts">{forms(hex).map(([n, v]) => <div key={n}><dt>{n}</dt><dd className="mono copyable"><span className="selectable">{v}</span><button className="icon-btn" aria-label={`Copy ${n}`} title="Copy" onClick={() => void copyText(v)}><Icon path={GLYPH.copy} size={14} /></button></dd></div>)}</dl>
          <Slider label="Lightness" unit="%" min={0} max={100} value={Math.round(L * 100)} onChange={(v) => set(v / 100, C, H)} />
          <Slider label="Strength" min={0} max={0.32} step={0.005} decimals={3} value={Math.min(0.32, C)} onChange={(v) => set(L, v, H)} />
          <Slider label="Hue" unit="°" min={0} max={360} value={Math.round(H)} onChange={(v) => set(L, C, v)} />
        </>
      }
    >
      <div className="lab">
        {current && (
          <section className="from-picture">
            <div className="lab-picture"><PictureFit url={shown.url} alt={current.name} size={shown.size} />{shown.url && <img hidden crossOrigin="anonymous" src={shown.url} alt="" onLoad={(e) => measure(e.currentTarget, current.path)} />}</div>
            <div><h2 className="label">Main colours of the picture</h2><div className="bands">{found?.of === current.path && found.list.map((f) => <button key={f.hex} style={{ background: f.hex, flexGrow: Math.max(0.04, f.share), color: luminance(f.hex) > 0.2 ? 'var(--label-dark)' : 'var(--label-light)' }} title={`${f.hex.toUpperCase()}, ${Math.round(f.share * 100)}%`} aria-label={`Use ${f.hex}`} onClick={() => choose(f.hex)}>{f.share > 0.09 ? f.hex.toUpperCase() : ''}</button>)}</div>{found?.of === current.path && <button className="btn small" onClick={() => void copyText(found.list.map((f) => f.hex).join(', '), 'Colours copied')}>Copy them all</button>}</div>
          </section>
        )}
        <section><h2 className="label">Shades</h2><div className="ramp">{shades(hex).map((c, i) => <Chip key={i} c={c} />)}</div></section>
        <section><h2 className="label">Colours that go with it</h2><div className="harmonies">{HARMONIES.map(([n, t]) => <div key={n}><small className="dim">{n}</small><div className="ramp">{harmony(hex, t).map((c, i) => <Chip key={i} c={c} />)}</div></div>)}</div></section>
        <section className="contrast">
          <div className="sample" style={{ background: behind, color: hex }}><b>Harbour lights at dusk</b><span>Can this be read easily?</span></div>
          <div>
            <h2 className="label">As text on another colour</h2>
            <p className="ratio mono">{ratio.toFixed(2)} : 1</p>
            <ul className="passes">{[['Body text', 4.5], ['Large text', 3], ['Best for reading', 7]].map(([n, v]) => <li key={n} data-ok={ratio >= (v as number)}>{n} <b>{ratio >= (v as number) ? 'Passes' : 'Too faint'}</b></li>)}</ul>
            <div className="chips"><label className="colour"><input type="color" aria-label="Colour behind the text" value={behind} onChange={(e) => setBehind(e.target.value)} /><span className="mono">{behind.toUpperCase()}</span></label><button className="btn small" onClick={() => { setHex(behind); setBehind(hex) }}>Swap</button>{ratio < 4.5 && better && <button className="btn small" onClick={() => choose(better)}>Fix it: {better.toUpperCase()}</button>}</div>
          </div>
        </section>
        {kept.length > 0 && <section><h2 className="label">Picked from the screen</h2><div className="ramp">{kept.map((c) => <Chip key={c} c={c} />)}</div></section>}
        <div>{!current && <button className="btn small" onClick={() => void pickInto(tool)}>Take colours from a picture</button>}</div>
      </div>
      {files.length > 0 && <FileStrip tool={tool} files={files} current={current?.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />}
    </ToolFrame>
  )
}
