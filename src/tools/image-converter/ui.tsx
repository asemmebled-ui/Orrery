import { useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { FORMAT_NAMES, FORMATS, LOSSY, SEE_THROUGH, type ImageFormat } from '../../shared/images'
import { Field, Segmented, Slider } from '../../renderer/components/controls'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { convertOptions, type ConvertOptions } from './options'

const ABOUT: Record<ImageFormat, string> = {
  png: 'An exact copy that keeps transparency. Files can be large.',
  jpg: 'Opens everywhere. Best for photos. No transparency.',
  webp: 'Smaller than JPG and keeps transparency. Fine for the web.',
  avif: 'The smallest files, but slow to make, and some programs cannot open it.',
  gif: 'Only 256 colours. Keeps movement from GIF and WebP.',
  tiff: 'An exact copy for printing and editing programs.',
  bmp: 'Very large and very simple, for old programs.'
}

export default function Converter() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const [options, setOptions] = useState<ConvertOptions>({ format: 'jpg', quality: 88, background: '#ffffff' })
  const set = (patch: Partial<ConvertOptions>): void => setOptions((o) => ({ ...o, ...patch }))
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const sample = useQuery<{ width: number; height: number; size: number }>(tool.id, 'sample', current && !job ? { path: current.path, ...options } : null, 250)
  const result = sample.data
  const url = sample.files[0]?.url ?? original.url
  const change = result && current ? Math.round((result.size / current.size - 1) * 100) : 0

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Convert ${plural(files.length, 'picture')} to ${FORMAT_NAMES[options.format]}` : 'Convert', disabled: !files.length || busy, why: files.length ? undefined : 'Add a picture first.',
        run: () => void start(options)
      }}
      settings={
        <>
          <Field label="Convert to" hint={ABOUT[options.format]}>
            {(id) => (
              <select id={id} className="input" value={options.format} onChange={(e) => set({ format: e.target.value as ImageFormat })}>
                {FORMATS.map((f) => <option key={f} value={f}>{FORMAT_NAMES[f]}</option>)}
              </select>
            )}
          </Field>
          {LOSSY.includes(options.format) && <Slider label="Quality" min={1} max={100} value={options.quality} onChange={(quality) => set({ quality })} onReset={() => set({ quality: 88 })} />}
          {!SEE_THROUGH.includes(options.format) && (
            <div className="field">
              <span className="label">Fill transparent parts with</span>
              <Segmented label="Fill transparent parts with" value={options.background === '#000000' ? 'black' : 'white'} onChange={(v) => set({ background: v === 'black' ? '#000000' : '#ffffff' })} options={[['white', 'White'], ['black', 'Black']]} />
            </div>
          )}
          <Presets toolId={tool.id} options={options} onLoad={(o) => {
            const loaded = convertOptions.safeParse(o)
            if (loaded.success) setOptions(loaded.data)
          }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add pictures to convert" /> : (
        <>
          <div className="plate">
            {sample.error ? <div className="outcome"><h2 className="display">{sample.error.message}</h2><p>{sample.error.hint}</p></div> : (
              <>
                <div className="picture" data-loading={sample.loading}>{url && <img src={url} alt={current.name} />}</div>
                <dl className="ledger" aria-live="polite">
                  <div><dt>Now</dt><dd className="mono">{current.ext.toUpperCase()}, {formatBytes(current.size)}</dd></div>
                  <div><dt>After</dt><dd className="mono">{sample.loading || !result ? 'Working it out' : `${FORMAT_NAMES[options.format]}, ${formatBytes(result.size)}`}</dd></div>
                  <div><dt>Size</dt><dd className="mono">{sample.loading || !result ? '' : change === 0 ? 'About the same' : `${Math.abs(change)}% ${change < 0 ? 'smaller' : 'larger'}`}</dd></div>
                  <div><dt>Pixels</dt><dd className="mono">{result ? `${result.width} × ${result.height}` : ''}</dd></div>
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
