import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { Field, NumberField, Segmented, Slider } from '../../renderer/components/controls'
import { Compare } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { squeezeOptions, type SqueezeOptions } from './options'

export default function Compressor() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const [o, setO] = useState<SqueezeOptions>({ by: 'quality', quality: 72, target: 200, format: 'same' })
  const set = (patch: Partial<SqueezeOptions>): void => setO((x) => ({ ...x, ...patch }))
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const sample = useQuery<{ of: string; width: number; height: number; size: number; quality: number; kind: string }>(tool.id, 'sample', current && !job ? { path: current.path, ...o } : null, 250)
  const r = sample.loading ? undefined : sample.data
  // While a new picture is being tried, the answer before belongs to another file.
  const mine = sample.data?.of === current?.path
  const saved = r && current ? Math.round((1 - r.size / current.size) * 100) : 0
  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Compress ${plural(files.length, 'picture')}` : 'Compress', disabled: busy || !files.length, why: files.length ? undefined : 'Add a picture first.', run: () => void start(o) }}
      settings={
        <>
          <Segmented label="Compress by" value={o.by} onChange={(by) => set({ by })} options={[['quality', 'Quality'], ['size', 'Target size']]} />
          {o.by === 'quality' ? <Slider label="Quality" min={5} max={100} value={o.quality} onChange={(quality) => set({ quality })} onReset={() => set({ quality: 72 })} />
            : <NumberField label="Keep each picture under" unit="KB" min={2} max={100000} value={o.target} onChange={(v) => { if (v) set({ target: v }) }} />}
          <Field label="Save as" hint={o.format === 'same' ? 'PNG keeps its sharp edges and uses fewer colours. HEIC, TIFF and BMP become JPG.' : o.format === 'jpg' ? 'Clear parts turn white.' : o.format === 'avif' ? 'The smallest, but slow to make, and some programs cannot open it.' : 'Smaller than JPG and keeps transparency.'}>
            {(id) => <select id={id} className="input" value={o.format} onChange={(e) => set({ format: e.target.value as SqueezeOptions['format'] })}><option value="same">Same as the original</option><option value="jpg">JPG</option><option value="webp">WebP</option><option value="avif">AVIF</option></select>}
          </Field>
          {o.by === 'size' && <p className="aside">Quality drops first. If that is not enough, the picture also gets fewer pixels.</p>}
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const got = squeezeOptions.safeParse(v); if (got.success) setO(got.data) }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add pictures to compress" /> : (
        <>
          <div className="plate">
            {sample.error ? <div className="outcome"><h2 className="display">{sample.error.message}</h2><p>{sample.error.hint}</p></div> : (
              <>
                <Compare key={current.path} before={original.url} after={mine ? (sample.files[0]?.url ?? null) : null} alt={current.name} loading={sample.loading} size={mine ? (sample.data ?? null) : original.size} />
                <dl className="ledger" aria-live="polite">
                  <div><dt>Now</dt><dd className="mono">{current.ext.toUpperCase()}, {formatBytes(current.size)}</dd></div>
                  <div><dt>After</dt><dd className="mono">{r ? `${r.kind.toUpperCase()}, ${formatBytes(r.size)}` : 'Working it out'}</dd></div>
                  <div><dt>Saving</dt><dd className="mono">{!r ? '' : saved > 0 ? `${saved}% smaller` : 'Nothing to gain'}</dd></div>
                  <div><dt>{o.by === 'size' ? 'Quality and pixels' : 'Pixels'}</dt><dd className="mono">{r && `${o.by === 'size' ? `${r.quality}, ` : ''}${r.width} × ${r.height}`}</dd></div>
                </dl>
              </>
            )}
          </div>
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
