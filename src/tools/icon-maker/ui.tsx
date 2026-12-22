import { useState } from 'react'
import { plural } from '../../shared/format'
import { Check, Colour, Field, Segmented, Slider } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { copyText } from '../../renderer/components/Words'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { HEAD, ICO_SIZES, iconOptions, type IconOptions } from './options'

export default function IconMaker() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [o, setO] = useState<IconOptions>({ make: 'web', sizes: [16, 24, 32, 48, 64, 128, 256], fit: 'whole', trim: false, padding: 0, background: null, round: 0, site: '', theme: '#14233c' })
  const [colour, setColour] = useState('#14233c')
  const set = (patch: Partial<IconOptions>): void => setO((x) => ({ ...x, ...patch }))
  // The words do not change the picture, so typing them does not redraw it.
  const got = useQuery<{ of: string; small: number }>(tool.id, 'sample', current && !job ? { path: current.path, ...o, sizes: [16], site: '', theme: '#000000' } : null, 120)
  const mine = got.data?.of === current?.path ? got : null
  const url = (i: number): string | undefined => mine?.files[i]?.url
  const why = !files.length ? 'Add a picture first.' : got.error ? got.error.message : o.make === 'ico' && !o.sizes.length ? 'Choose at least one size.' : undefined
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length > 1 ? `Make ${plural(files.length, 'icon')}` : o.make === 'web' ? 'Make the favicon set' : 'Make the icon', disabled: busy || why !== undefined, why, run: () => void start(o) }}
      settings={
        <>
          <Segmented label="Make" value={o.make} onChange={(make) => set({ make })} options={[['web', 'Website set'], ['ico', 'One .ico file']]} />
          {o.make === 'ico' && (
            <div className="field"><span className="label">Sizes inside</span><div className="size-picks" role="group" aria-label="Sizes inside">{ICO_SIZES.map((n) => <button key={n} className="btn small mono" aria-pressed={o.sizes.includes(n)} onClick={() => set({ sizes: o.sizes.includes(n) ? o.sizes.filter((x) => x !== n) : [...o.sizes, n] })}>{n}</button>)}</div></div>
          )}
          <Segmented label="Fit" value={o.fit} onChange={(fit) => set({ fit })} options={[['whole', 'Show it all'], ['fill', 'Fill the square']]} />
          <Check checked={o.trim} onChange={(trim) => set({ trim })}>Trim empty edges first</Check>
          <Slider label="Space around it" unit="%" min={0} max={40} value={Math.round(o.padding * 100)} onChange={(v) => set({ padding: v / 100 })} onReset={() => set({ padding: 0 })} />
          <Slider label="Round corners" unit="%" min={0} max={50} value={Math.round(o.round * 100)} onChange={(v) => set({ round: v / 100 })} onReset={() => set({ round: 0 })} />
          <Check checked={o.background !== null} onChange={(on) => set({ background: on ? colour : null })}>Colour behind it</Check>
          {o.background !== null && <Colour label="Background" value={colour} onChange={(c) => { setColour(c); set({ background: c }) }} />}
          {o.make === 'web' && (
            <>
              <Field label="Name of the site">{(id) => <input id={id} className="input" maxLength={60} placeholder="My site" value={o.site} onChange={(e) => set({ site: e.target.value })} />}</Field>
              <Colour label="Colour of the phone's address bar" value={o.theme} onChange={(theme) => set({ theme })} />
              <div><button className="btn small" onClick={() => void copyText(HEAD)}><Icon path={GLYPH.copy} size={14} />Copy the page code</button></div>
            </>
          )}
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const p = iconOptions.safeParse(v); if (p.success) { setO(p.data); if (p.data.background) setColour(p.data.background) } }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a picture to make into an icon" /> : (
        <>
          {got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
            <div className="icon-bench" data-ready={mine !== null && !got.loading}>
              <div className="icon-large">{url(0) && <img src={url(0)} width={256} height={256} alt={`${current.name} as an icon`} />}</div>
              <div className="icon-uses">
                <section><h3>True sizes</h3><div className="icon-row">{[128, 64, 48, 32, 16].map((n, i) => <figure key={n}>{url(i + 1) ? <img src={url(i + 1)} width={n} height={n} alt="" /> : <span style={{ width: n, height: n }} />}<figcaption className="mono">{n}</figcaption></figure>)}</div></section>
                {o.make === 'web' ? (
                  <>
                    <section><h3>In a browser</h3><div className="icon-tabs">{(['light', 'dark'] as const).map((t) => <span key={t} className="icon-tab" data-tone={t}>{url(5) && <img src={url(5)} width={16} height={16} alt="" />}<span className="truncate">{o.site || 'My site'}</span></span>)}</div></section>
                    <section><h3>On a phone</h3><div className="icon-row"><figure>{url(6) && <img className="phone-apple" src={url(6)} width={60} height={60} alt="" />}<figcaption>iPhone</figcaption></figure><figure>{url(7) && <img className="phone-android" src={url(7)} width={60} height={60} alt="" />}<figcaption>Android</figcaption></figure></div></section>
                  </>
                ) : <section><h3>In a taskbar</h3><div className="icon-tabs">{(['light', 'dark'] as const).map((t) => <span key={t} className="icon-tab bar" data-tone={t}>{url(4) && <img src={url(4)} width={32} height={32} alt="" />}</span>)}</div></section>}
                {mine?.data && mine.data.small < 256 && <p className="verdict" data-tone="bad">This picture is only {mine.data.small} pixels across, so the larger icons will look soft.</p>}
              </div>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
