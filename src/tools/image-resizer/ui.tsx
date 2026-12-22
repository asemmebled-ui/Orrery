import { useState, type CSSProperties } from 'react'
import { plural } from '../../shared/format'
import { Check, Field, NumberField, Segmented } from '../../renderer/components/controls'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { resizeOptions, targetSize, type ResizeOptions, type Size } from './size'

const SIZES: readonly (readonly [string, number, number])[] = [
  ['1080p wallpaper', 1920, 1080], ['1440p wallpaper', 2560, 1440], ['4K wallpaper', 3840, 2160],
  ['Square post', 1080, 1080], ['Tall story', 1080, 1920], ['Email', 1280, 1280], ['Avatar', 512, 512]
]
const START: ResizeOptions = { mode: 'fit', width: 1920, height: 1080, percent: 50, fill: 'crop', allowEnlarge: false }

export default function Resizer() {
  const { files, job, busy, start } = useTool(tool)
  const [options, setOptions] = useState(START)
  const picked = useUi((s) => s.picked[tool.id])
  const [measured, setMeasured] = useState<{ path: string } & Size>()
  const set = (patch: Partial<ResizeOptions>): void => setOptions((o) => ({ ...o, ...patch }))

  const current = files.find((f) => f.path === picked) ?? files[0]
  const preview = usePreview(tool.id, current)
  const checked = resizeOptions.safeParse(options)
  const from = preview.size ?? (current && measured?.path === current.path ? measured : null)
  const to = from && checked.success ? targetSize(from, options) : null
  const shape = to ?? from
  const preset = SIZES.find(([, w, h]) => w === options.width && h === options.height)?.[0] ?? ''

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Resize ${plural(files.length, 'picture')}` : 'Resize',
        disabled: !files.length || !checked.success || busy,
        why: !files.length ? 'Add a picture first.' : checked.success ? undefined : checked.error.issues[0]?.message,
        run: () => void start(options)
      }}
      settings={
        <>
          <Segmented label="How to resize" value={options.mode} onChange={(mode) => set({ mode })} options={[['fit', 'Fit inside'], ['exact', 'Exact'], ['percent', 'Percent']]} />
          {options.mode === 'percent' ? (
            <NumberField label="Scale" unit="%" value={options.percent} max={1000} onChange={(v) => set({ percent: v ?? 100 })} />
          ) : (
            <>
              <div className="pair">
                <NumberField label="Width" unit="px" placeholder="Any" value={options.width} onChange={(width) => set({ width })} />
                <span className="x" aria-hidden="true">×</span>
                <NumberField label="Height" unit="px" placeholder="Any" value={options.height} onChange={(height) => set({ height })} />
              </div>
              <Field label="Common sizes">
                {(id) => (
                  <select id={id} className="input" value={preset} onChange={(e) => {
                    const size = SIZES.find(([name]) => name === e.target.value)
                    if (size) set({ width: size[1], height: size[2] })
                  }}>
                    <option value="" disabled>Choose a size</option>
                    {SIZES.map(([name, w, h]) => <option key={name} value={name}>{`${name} (${w} × ${h})`}</option>)}
                  </select>
                )}
              </Field>
            </>
          )}
          {options.mode === 'fit' && (
            <Check checked={options.allowEnlarge} onChange={(allowEnlarge) => set({ allowEnlarge })} note="Enlarging makes a picture softer.">Enlarge smaller pictures</Check>
          )}
          {options.mode === 'exact' && (
            <div className="field">
              <span className="label">If the shape is different</span>
              <Segmented label="If the shape is different" value={options.fill} onChange={(fill) => set({ fill })} options={[['crop', 'Crop edges'], ['stretch', 'Stretch']]} />
            </div>
          )}
          <Presets toolId={tool.id} options={options} onLoad={(o) => {
            const loaded = resizeOptions.safeParse(o)
            if (loaded.success) setOptions(loaded.data)
          }} />
        </>
      }
    >
      {job ? (
        <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} />
      ) : !current ? (
        <EmptyWell tool={tool} title="Add pictures to resize" />
      ) : (
        <>
          <div className="measure">
            {preview.problem && <p>{preview.problem}</p>}
            {from && <span className="was">Now <span className="mono">{from.width} × {from.height}</span></span>}
            <div className="frame" style={{ '--ratio': shape ? shape.width / shape.height : 1, visibility: shape ? 'visible' : 'hidden' } as CSSProperties}>
              {preview.url && <img key={preview.url} src={preview.url} alt={current.name} data-fill={options.mode === 'exact' ? options.fill : 'crop'} onLoad={(e) => setMeasured({ path: current.path, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />}
              {to && <><div className="ruler x"><span>{to.width} px</span></div><div className="ruler y"><span>{to.height} px</span></div></>}
            </div>
          </div>
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
