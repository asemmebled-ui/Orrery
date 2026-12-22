import { useState } from 'react'
import { plural } from '../../shared/format'
import { MODELS } from '../../shared/models'
import { Check, Colour, Segmented } from '../../renderer/components/controls'
import { fetchLabel, fetchModel, ModelCard, onlyFetched, useModel } from '../../renderer/components/Model'
import { PictureFit } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { cutOptions, type CutOptions, type CutSample } from './options'

export default function BackgroundRemover() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const [o, setO] = useState<CutOptions>({ background: null, crop: false, format: 'png' })
  const [colour, setColour] = useState('#ffffff')
  const [before, setBefore] = useState(false)
  const set = (patch: Partial<CutOptions>): void => setO((x) => ({ ...x, ...patch }))
  const model = useModel(tool.id, job)
  const stage = job && !onlyFetched(job) ? job : null
  // Colour and cropping are shown by the interface, so changing them does not run the model again.
  const got = useQuery<CutSample>(tool.id, 'sample', current && !stage && model?.ready ? { path: current.path } : null, 150)
  const cut = got.data?.of === current?.path && !got.loading ? (got.data ?? null) : null
  const missing = model !== null && !model.ready
  const nothing = files.length === 1 && cut !== null && !cut.box
  return (
    <ToolFrame
      tool={tool}
      action={missing && files.length
        ? { label: fetchLabel(MODELS.cutout, model), disabled: busy, run: () => void fetchModel(tool.id, MODELS.cutout, o) }
        : { label: files.length > 1 ? `Cut out ${plural(files.length, 'picture')}` : 'Save the cutout', disabled: busy || !files.length || nothing || (files.length === 1 && got.error !== null), why: !files.length ? 'Add a picture first.' : (got.error?.message ?? 'No clear subject was found in this picture.'), run: () => void start(o) }}
      settings={
        <>
          <div className="field"><span className="label">Behind the subject</span><Segmented label="Behind the subject" value={o.background === null ? 'clear' : 'colour'} onChange={(v) => set({ background: v === 'clear' ? null : colour, format: v === 'clear' && o.format === 'jpg' ? 'png' : o.format })} options={[['clear', 'Nothing'], ['colour', 'A colour']]} /></div>
          {o.background !== null && <Colour label="Colour" value={colour} onChange={(c) => { setColour(c); set({ background: c }) }} />}
          <Check checked={o.crop} onChange={(crop) => set({ crop })}>Crop to the subject</Check>
          <Segmented label="Save as" value={o.format} onChange={(format) => set({ format, background: format === 'jpg' ? (o.background ?? colour) : o.background })} options={[['png', 'PNG'], ['webp', 'WebP'], ['jpg', 'JPG']]} />
          <p className="aside">Runs on this PC, in about ten to twenty seconds a picture. Best with one clear subject. Fine hair and glass are the hard parts, so look at the edges before you use it.</p>
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const p = cutOptions.safeParse(v); if (p.success) { setO(p.data); if (p.data.background) setColour(p.data.background) } }} />
        </>
      }
    >
      {stage ? <JobStage job={stage} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a picture to cut out" /> : (
        <>
          {missing ? <ModelCard spec={MODELS.cutout} info={model} /> : got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
            <div className="compare">
              <PictureFit key={current.path} url={cut && !before ? (got.files[0]?.url ?? null) : original.url} size={cut} alt={cut && !before ? `${current.name}, cut out` : current.name} dim={!cut} behind={cut && !before ? o.background : null}>
                {(f) => cut?.box && o.crop && !before && <span className="crop-mark" style={{ left: cut.box.left * f.scale, top: cut.box.top * f.scale, width: cut.box.width * f.scale, height: cut.box.height * f.scale }} />}
              </PictureFit>
              {!cut && <p className="over-note" role="status">Finding the subject</p>}
              {cut && !cut.box && <p className="over-note" role="status">No clear subject was found</p>}
              {cut?.box && <button className="btn small zoom-btn" aria-pressed={before} onClick={() => setBefore(!before)}>{before ? 'Show the cutout' : 'Show the original'}</button>}
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
