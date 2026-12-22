import { useEffect, useRef, useState } from 'react'
import { plural } from '../../shared/format'
import { Field, NumberField, Slider } from '../../renderer/components/controls'
import { CropFrame } from '../../renderer/components/CropFrame'
import { Icon } from '../../renderer/components/Icon'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useUi } from '../../renderer/lib/store'
import { NO_EDIT, type Edit } from './crop'
import { bounds, fit, largest, pixels, turned, type Crop, type Size } from '../../shared/crop'
import tool from './manifest'

const SHAPES = [
  ['free', 'Free', null], ['original', 'Original shape', null], ['1:1', 'Square, 1:1', 1], ['circle', 'Circle', 1], ['4:3', '4:3', 4 / 3], ['3:4', '3:4', 3 / 4],
  ['3:2', '3:2', 3 / 2], ['2:3', '2:3', 2 / 3], ['16:9', 'Widescreen, 16:9', 16 / 9], ['9:16', 'Tall story, 9:16', 9 / 16]
] as const
type Shape = (typeof SHAPES)[number][0]

export default function Cropper() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const [shape, setShape] = useState<Shape>('free')
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [measured, setMeasured] = useState<{ url: string } & Size>()

  const current = files.find((f) => f.path === picked) ?? files[0]
  const preview = usePreview(tool.id, current)
  const size = preview.size ?? (measured && measured.url === preview.url ? measured : null)
  const edit = (current && edits[current.path]) ?? NO_EDIT
  const change = (patch: Partial<Edit>): void => { if (current) setEdits((all) => ({ ...all, [current.path]: { ...edit, ...patch } })) }

  const fixed = SHAPES.find(([id]) => id === shape)![2]
  const base = size && turned(size, edit.quarter)
  const ratio = shape === 'original' && base ? base.width / base.height : fixed
  const crop = base && (edit.crop ? fit(base, edit.angle, edit.crop) : largest(base, edit.angle, fixed))
  const area = base && crop && pixels(bounds(base, edit.angle), crop)
  const setSide = (side: 'w' | 'h', v: number | null): void => {
    if (!base || !crop || !v) return
    const next = side === 'w' ? { w: v, h: ratio ? v / ratio : crop.h } : { h: v, w: ratio ? v * ratio : crop.w }
    change({ crop: fit(base, edit.angle, { ...crop, ...next }) })
  }
  const turn = (by: 1 | 3): void => change({ quarter: ((edit.quarter + by) % 4) as Edit['quarter'], crop: null })

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Crop ${plural(files.length, 'picture')}` : 'Crop', disabled: !files.length || busy || preview.problem !== null, why: files.length ? (preview.problem ?? undefined) : 'Add a picture first.',
        run: () => void start({ edits: files.map((f) => edits[f.path] ?? NO_EDIT), circle: shape === 'circle', ratio: fixed })
      }}
      settings={
        <>
          <Field label="Shape" hint={shape === 'circle' ? 'Corners become transparent. JPG and BMP pictures are saved as PNG.' : undefined}>
            {(id) => (
              <select id={id} className="input" value={shape} onChange={(e) => {
                setShape(e.target.value as Shape)
                setEdits((all) => Object.fromEntries(Object.entries(all).map(([path, one]) => [path, { ...one, crop: null }])))
              }}>
                {SHAPES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            )}
          </Field>
          <div className="pair">
            <NumberField label="Width" unit="px" value={area?.width ?? null} max={100000} onChange={(v) => setSide('w', v)} />
            <span className="x" aria-hidden="true">×</span>
            <NumberField label="Height" unit="px" value={area?.height ?? null} max={100000} onChange={(v) => setSide('h', v)} />
          </div>
          <div className="field">
            <span className="label">Turn</span>
            <div className="turns">
              <button className="btn" aria-label="Turn left" title="Turn left" onClick={() => turn(3)}><Icon path="M5 9a8 8 0 1 1-1 6 M5 4v5h5" size={18} /></button>
              <button className="btn" aria-label="Turn right" title="Turn right" onClick={() => turn(1)}><Icon path="M19 9a8 8 0 1 0 1 6 M19 4v5h-5" size={18} /></button>
              <button className="btn" aria-label="Mirror" title="Mirror" aria-pressed={edit.mirror} onClick={() => change({ mirror: !edit.mirror })}><Icon path="M12 3v18 M9 7 3 17h6z M15 7l6 10h-6z" size={18} /></button>
              <button className="btn" aria-label="Flip upside down" title="Flip upside down" aria-pressed={edit.flip} onClick={() => change({ flip: !edit.flip })}><Icon path="M3 12h18 M7 9l10-6v6z M7 15l10 6v-6z" size={18} /></button>
            </div>
          </div>
          <Slider label="Straighten" unit="°" min={-45} max={45} step={0.1} decimals={1} value={edit.angle} onChange={(angle) => change({ angle })} onReset={() => change({ angle: 0 })} />
          <div><button className="btn quiet small" onClick={() => change(NO_EDIT)}>Reset this picture</button></div>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a picture to crop" /> : (
        <>
          {preview.problem && <div className="outcome"><h2 className="display">{preview.problem}</h2><p>It may be damaged, or its extension may not match what is inside.</p></div>}
          {preview.url && !preview.problem && (
            <Table
              url={preview.url} name={current.name} size={size} edit={edit} crop={crop} ratio={ratio} circle={shape === 'circle'} onCrop={(c) => change({ crop: c })}
              onSize={(s) => setMeasured({ url: preview.url!, ...s })}
            />
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}

interface TableProps { url: string; name: string; size: Size | null; edit: Edit; crop: Crop | null; ratio: number | null; circle: boolean; onCrop: (c: Crop) => void; onSize: (s: Size) => void }

function Table({ url, name, size, edit, crop, ratio, circle, onCrop, onSize }: TableProps) {
  const room = useRef<HTMLDivElement>(null)
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 })
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => { if (e) setSpace({ width: e.contentRect.width, height: e.contentRect.height }) })
    watch.observe(room.current!)
    return () => watch.disconnect()
  }, [])

  const base = size && turned(size, edit.quarter)
  const box = base && bounds(base, edit.angle)
  const k = box ? Math.min(space.width / box.width, space.height / box.height) : 0

  return (
    <div className="crop-table">
      <div className="room" ref={room}>
        <div className="crop-box" style={{ width: (box?.width ?? 0) * k, height: (box?.height ?? 0) * k }}>
          <img
            src={url} alt={name} draggable={false} onLoad={(e) => onSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
            style={{ width: (size?.width ?? 0) * k, height: (size?.height ?? 0) * k, transform: `translate(-50%, -50%) rotate(${edit.quarter * 90 + edit.angle}deg) scale(${edit.mirror ? -1 : 1}, ${edit.flip ? -1 : 1})` }}
          />
          {base && crop && <CropFrame base={base} angle={edit.angle} k={k} crop={crop} ratio={ratio} circle={circle} onCrop={onCrop} />}
        </div>
      </div>
    </div>
  )
}
