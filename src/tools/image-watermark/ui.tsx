import { useState } from 'react'
import { plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { Check, Colour, Field, Segmented, Slider } from '../../renderer/components/controls'
import { PictureFit } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { markOptions, SPOTS, type MarkOptions } from './options'

const SPOT_NAMES = ['Top left', 'Top', 'Top right', 'Left', 'Middle', 'Right', 'Bottom left', 'Bottom', 'Bottom right']

export default function Watermark() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const [o, setO] = useState<MarkOptions>({ kind: 'text', text: '© 2026', colour: '#ffffff', shadow: true, logo: null, size: 0.28, opacity: 0.75, angle: 0, spot: 'southeast', margin: 0.04, repeat: false })
  const [logo, setLogo] = useState<FileInfo | null>(null)
  const set = (patch: Partial<MarkOptions>): void => setO((x) => ({ ...x, ...patch }))
  const nothing = o.kind === 'text' ? !o.text.trim() : !o.logo
  const sample = useQuery<{ of: string }>(tool.id, 'sample', current && !job && !nothing ? { path: current.path, ...o } : null, 90)
  const mine = sample.data?.of === current?.path && !nothing
  const choose = async (): Promise<void> => {
    const got = await call('files:pick', { extensions: tool.accepts.extensions, multiple: false })
    if (got?.[0]) { setLogo(got[0]); set({ logo: got[0].path }) }
  }
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Mark ${plural(files.length, 'picture')}` : 'Mark', disabled: busy || !files.length || nothing, why: !files.length ? 'Add a picture first.' : o.kind === 'text' ? 'Write some words first.' : 'Choose a logo first.', run: () => void start(o) }}
      settings={
        <>
          <Segmented label="Watermark" value={o.kind} onChange={(kind) => set({ kind })} options={[['text', 'Words'], ['logo', 'Logo']]} />
          {o.kind === 'text' ? (
            <>
              <Field label="Words">{(id) => <input id={id} className="input" maxLength={200} value={o.text} onChange={(e) => set({ text: e.target.value })} />}</Field>
              <Colour label="Colour" value={o.colour} onChange={(colour) => set({ colour })} />
              <Check checked={o.shadow} onChange={(shadow) => set({ shadow })}>Dark edge around the letters</Check>
            </>
          ) : (
            <div className="field"><span className="label">Logo</span><div className="setting-row"><span className="truncate">{o.logo ? shortenName(logo?.name ?? o.logo.split(/[\\/]/).at(-1)!, 24) : 'None yet'}</span><button className="btn small" onClick={() => void choose()}>Choose</button></div><small className="dim">A PNG with a clear background looks best.</small></div>
          )}
          <Slider label="Size" unit="%" min={2} max={100} value={Math.round(o.size * 100)} onChange={(v) => set({ size: v / 100 })} onReset={() => set({ size: 0.28 })} />
          <Slider label="Strength" unit="%" min={3} max={100} value={Math.round(o.opacity * 100)} onChange={(v) => set({ opacity: v / 100 })} onReset={() => set({ opacity: 0.75 })} />
          <Slider label="Slant" unit="°" min={-90} max={90} value={o.angle} onChange={(angle) => set({ angle })} onReset={() => set({ angle: 0 })} />
          <Check checked={o.repeat} onChange={(repeat) => set({ repeat })}>Repeat across the picture</Check>
          {!o.repeat && (
            <>
              <div className="field"><span className="label">Where</span><div className="spots" role="group" aria-label="Where">{SPOTS.map((s, i) => <button key={s} aria-label={SPOT_NAMES[i]} title={SPOT_NAMES[i]} aria-pressed={o.spot === s} onClick={() => set({ spot: s })} />)}</div></div>
              <Slider label="Distance from the edge" unit="%" min={0} max={30} value={Math.round(o.margin * 100)} onChange={(v) => set({ margin: v / 100 })} onReset={() => set({ margin: 0.04 })} />
            </>
          )}
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const got = markOptions.safeParse(v); if (got.success) { setLogo(null); setO(got.data) } }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add pictures to mark" /> : (
        <>
          {sample.error ? <div className="outcome"><h2 className="display">{sample.error.message}</h2><p>{sample.error.hint}</p></div> : <PictureFit key={current.path} url={mine ? (sample.files[0]?.url ?? original.url) : original.url} alt={current.name} />}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
