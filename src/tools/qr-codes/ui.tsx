import { useMemo, useState } from 'react'
import { contrast, luminance } from '../../shared/contrast'
import { parseWebUrl } from '../../shared/manifest'
import { plural } from '../../shared/format'
import { Check, Colour, Field, NumberField, Segmented } from '../../renderer/components/controls'
import { PictureFit } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText, useDraft } from '../../renderer/lib/drafts'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { matrix, QUIET, svg, textOf, type Content, type Level } from './qr'

interface Read { text: string; format: string; box: [number, number][]; width: number; height: number }
const FIRST = { text: '', name: '', password: '', hidden: false, person: '', phone: '', email: '', site: '' }
export default function QrCodes() {
  const { files, job, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [want, setWant] = useState<'make' | 'read'>('make')
  const mode = files.length ? 'read' : want
  const [kind, setKind] = useDraft<Content['kind']>('qr:kind', 'text')
  const [d, setD] = useDraft('qr:fields', FIRST)
  const set = (patch: Partial<typeof FIRST>): void => setD((x) => ({ ...x, ...patch }))
  const [level, setLevel] = useState<Level>('M')
  const [dark, setDark] = useState('#000000')
  const [light, setLight] = useState('#ffffff')
  const [size, setSize] = useState(1024)
  const [as, setAs] = useState<'png' | 'svg'>('png')
  const text = textOf(kind === 'text' ? { kind, text: d.text } : kind === 'wifi' ? { kind, name: d.name, password: d.password, hidden: d.hidden } : { kind, name: d.person, phone: d.phone, email: d.email, site: d.site })
  const m = useMemo(() => matrix(text, level), [text, level])
  const got = useQuery<Read[]>(tool.id, 'read', mode === 'read' && current ? { path: current.path } : null)
  const shown = usePreview('image-converter', mode === 'read' ? current : undefined)
  const found = got.loading ? undefined : got.data
  const faint = contrast(dark, light) < 4
  const backwards = luminance(dark) > luminance(light)
  const inches = m ? m.size + QUIET * 2 : 0
  const name = kind === 'wifi' ? `Wi-Fi ${d.name}` : kind === 'contact' ? d.person : (parseWebUrl(d.text)?.hostname ?? 'QR code')

  return (
    <ToolFrame
      tool={tool} savesFiles={mode === 'make'}
      action={mode === 'make' ? { label: 'Save the code', disabled: !m || job?.status === 'running', why: !text ? 'Fill in what the code should hold.' : !m ? 'This is too much for one code. Shorten it, or choose less repair.' : undefined, run: () => { if (m) void start({ name, kind: as, svg: svg(m, dark, light, size) }, []) } } : { label: 'Copy what it says', disabled: !found?.length, why: !current ? 'Add a picture first.' : found && !found.length ? 'No code was found.' : undefined, run: () => void copyText((found ?? []).map((f) => f.text).join('\n')) }}
      settings={
        <>
          <Segmented label="Do this" value={mode} onChange={(v) => { setWant(v); useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: [] } })) }} options={[['make', 'Make'], ['read', 'Read']]} />
          {mode === 'make' ? (
            <>
              <div className="field"><span className="label">It holds</span><Segmented label="It holds" value={kind} onChange={setKind} options={[['text', 'Link or text'], ['wifi', 'Wi-Fi'], ['contact', 'Contact']]} /></div>
              {kind === 'text' && <Field label="Link or text">{(id) => <textarea id={id} className="input" rows={4} spellCheck={false} placeholder="https://…" value={d.text} onChange={(e) => set({ text: e.target.value })} />}</Field>}
              {kind === 'wifi' && <><Field label="Network name">{(id) => <input id={id} className="input" spellCheck={false} value={d.name} onChange={(e) => set({ name: e.target.value })} />}</Field><Field label="Wi-Fi password" hint="Anyone who scans the code can read this.">{(id) => <input id={id} className="input" spellCheck={false} value={d.password} onChange={(e) => set({ password: e.target.value })} />}</Field><Check checked={d.hidden} onChange={(hidden) => set({ hidden })}>The network is hidden</Check></>}
              {kind === 'contact' && ([['person', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['site', 'Website']] as const).map(([k, n]) => <Field key={k} label={n}>{(id) => <input id={id} className="input" value={d[k]} onChange={(e) => set({ [k]: e.target.value })} />}</Field>)}
              <div className="two"><Colour label="Code" value={dark} onChange={setDark} /><Colour label="Behind it" value={light} onChange={setLight} /></div>
              {(faint || backwards) && <p className="caution" role="alert">{faint ? 'These colours are too alike. Many phones will not be able to read this.' : 'The code is lighter than what is behind it. Some phones cannot read that.'}</p>}
              <Field label="Repair" hint="More repair still works with a scratch or a sticker on it, but makes the squares smaller.">{(id) => <select id={id} className="input" value={level} onChange={(e) => setLevel(e.target.value as Level)}><option value="L">Little, 7%</option><option value="M">Normal, 15%</option><option value="Q">Much, 25%</option><option value="H">Most, 30%</option></select>}</Field>
              <Segmented label="File" value={as} onChange={setAs} options={[['png', 'PNG'], ['svg', 'SVG, for print']]} />
              {as === 'png' && <NumberField label="Size" unit="px" min={100} max={8000} value={size} onChange={(v) => setSize(v ?? 100)} />}
            </>
          ) : <p className="aside">Drop a photo or a screenshot, or paste one with Ctrl+V. Most other barcodes are read too. Links are never opened by themselves.</p>}
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : mode === 'make' ? (
        m ? (
          <div className="gif-view"><svg className="qr" role="img" aria-label="The QR code" viewBox={`${-QUIET} ${-QUIET} ${inches} ${inches}`} shapeRendering="crispEdges"><rect x={-QUIET} y={-QUIET} width={inches} height={inches} fill={light} /><path d={m.path} fill={dark} /></svg></div>
        ) : <div className="well"><h2 className="display">{text ? 'That is too much for one code' : 'Your code appears here'}</h2><p>{text ? 'A link to the text works better than the text itself.' : 'Write a link or some text on the right. The code changes as you type.'}</p></div>
      ) : !current ? <EmptyWell tool={tool} title="Add a picture with a code in it" /> : (
        <>
          <PictureFit url={shown.url} alt={current.name} size={shown.size} dim={got.loading}>
            {({ width, scale }) => found?.map((f, i) => <svg key={i} className="code-mark" viewBox={`0 0 ${f.width} ${f.height}`} style={{ width: width * scale, height: (width * scale * f.height) / f.width }}><polygon points={f.box.map((p) => p.join(',')).join(' ')} /></svg>)}
          </PictureFit>
          <ul className="reads" aria-live="polite">
            {got.error && <li>{got.error.message}</li>}
            {found?.map((f, i) => { const link = parseWebUrl(f.text); return <li key={i}><span><span className="selectable">{f.text}</span><small>{f.format}</small></span><span className="row">{link && <button className="btn small" onClick={() => void call('link:open', link.href)}>Open…</button>}<button className="btn small" onClick={() => void copyText(f.text)}>Copy</button></span></li> })}
            {found && !found.length && <li>No code was found in this picture. A sharper or closer photo often helps.</li>}
            {found && found.length > 1 && <li className="dim">{plural(found.length, 'code')} found</li>}
          </ul>
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
