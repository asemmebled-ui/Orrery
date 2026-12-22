import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { plural } from '../../shared/format'
import { MODELS } from '../../shared/models'
import { Segmented } from '../../renderer/components/controls'
import { fetchLabel, fetchModel, ModelCard, onlyFetched, useModel } from '../../renderer/components/Model'
import { Compare } from '../../renderer/components/Picture'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { usePreview } from '../../renderer/lib/preview'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { LIMIT, upOptions, type UpOptions } from './options'

interface Sample { of: string; width: number; height: number; full: { width: number; height: number }; area: { left: number; top: number; width: number; height: number } }
const MIDDLE = { x: 0.5, y: 0.5 }

export default function Upscaler() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const original = usePreview(tool.id, current)
  const [o, setO] = useState<UpOptions>({ times: 2, subject: 'photo', format: 'png' })
  const [spots, setSpots] = useState<Record<string, { x: number; y: number }>>({})
  const set = (patch: Partial<UpOptions>): void => setO((x) => ({ ...x, ...patch }))
  const spot = (current && spots[current.path]) ?? MIDDLE
  const aim = (x: number, y: number): void => { if (current) setSpots((s) => ({ ...s, [current.path]: { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } })) }
  const model = useModel(tool.id, job)
  const stage = job && !onlyFetched(job) ? job : null
  const got = useQuery<Sample>(tool.id, 'sample', current && !stage && model?.ready ? { path: current.path, times: o.times, subject: o.subject, ...spot } : null, 220)
  const s = got.data?.of === current?.path ? (got.data ?? null) : null
  const missing = model !== null && !model.ready
  const large = files.length === 1 && s ? s.full.width * s.full.height * o.times ** 2 > LIMIT || s.full.width * s.full.height * 16 > LIMIT * 4 : false
  const click = (e: PointerEvent): void => { const r = e.currentTarget.getBoundingClientRect(); aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
  const key = (e: KeyboardEvent): void => {
    const [dx, dy] = ({ ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
    if (dx || dy) { e.preventDefault(); aim(spot.x + dx, spot.y + dy) }
  }
  const share = (v: number, of: number): string => `${(v / of) * 100}%`
  return (
    <ToolFrame
      tool={tool}
      action={missing && files.length
        ? { label: fetchLabel(MODELS.upscale, model), disabled: busy, run: () => void fetchModel(tool.id, MODELS.upscale, o) }
        : { label: files.length > 1 ? `Enlarge ${plural(files.length, 'picture')}` : `Enlarge ${o.times}×`, disabled: busy || !files.length || large || (files.length === 1 && got.error !== null), why: !files.length ? 'Add a picture first.' : (got.error?.message ?? 'This picture is already too large to enlarge this much.'), run: () => void start(o) }}
      settings={
        <>
          <Segmented label="Enlarge" value={String(o.times) as '2' | '4'} onChange={(v) => set({ times: v === '2' ? 2 : 4 })} options={[['2', '2×'], ['4', '4×']]} />
          <div className="field"><span className="label">What it shows</span><Segmented label="What it shows" value={o.subject} onChange={(subject) => set({ subject })} options={[['photo', 'Photo'], ['drawing', 'Drawing']]} /></div>
          <Segmented label="Save as" value={o.format} onChange={(format) => set({ format })} options={[['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']]} />
          {s && original.url && (
            <div className="field">
              <span className="label">Look at another part</span>
              <div className="finder" role="button" tabIndex={0} aria-label="Part shown in the preview. Arrow keys move it." onPointerDown={click} onKeyDown={key}>
                <img src={original.url} alt="" draggable={false} />
                <span style={{ left: share(s.area.left, s.full.width), top: share(s.area.top, s.full.height), width: share(s.area.width, s.full.width), height: share(s.area.height, s.full.height) }} />
              </div>
            </div>
          )}
          <p className="aside">Runs on your graphics card. The model invents fine detail that looks right, so do not rely on it to read a blurred face, number plate or word.</p>
          <Presets toolId={tool.id} options={o} onLoad={(v) => { const p = upOptions.safeParse(v); if (p.success) setO(p.data) }} />
        </>
      }
    >
      {stage ? <JobStage job={stage} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a picture to enlarge" /> : (
        <>
          {missing ? <ModelCard spec={MODELS.upscale} info={model} /> : got.error ? <div className="outcome"><h2 className="display">{got.error.message}</h2><p>{got.error.hint}</p></div> : (
            <div className="plate">
              <Compare key={current.path} before={s ? (got.files[0]?.url ?? null) : original.url} after={s ? (got.files[1]?.url ?? null) : null} alt={current.name} loading={got.loading} size={s} labels={['Plain', 'Model']} />
              <dl className="ledger" aria-live="polite">
                <div><dt>Now</dt><dd className="mono">{s && `${s.full.width} × ${s.full.height}`}</dd></div>
                <div><dt>After</dt><dd className="mono">{s && `${s.full.width * o.times} × ${s.full.height * o.times}`}</dd></div>
                <div><dt>Shown here</dt><dd>{got.loading ? 'Enlarging a part' : s && s.area.width < s.full.width ? 'A part of it, enlarged' : 'All of it, enlarged'}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
        </>
      )}
    </ToolFrame>
  )
}
