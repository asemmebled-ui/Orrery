import { useCallback, useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { formatTime } from '../../shared/time'
import type { VideoInfo } from '../../shared/video'
import { Field, NumberField, Segmented } from '../../renderer/components/controls'
import { Player } from '../../renderer/components/Player'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { compressOptions, plan, type CompressOptions } from './plan'

const ABOUT = { 'Very good': 'Hard to tell from the original', Good: 'Clean for watching', Soft: 'Some detail is lost', Rough: 'Visibly blocky. Trim it for a better result' }

export default function Compress() {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [options, setOptions] = useState<CompressOptions>({ target: 10, res: null })
  const [other, setOther] = useState(false)
  const [at, setAt] = useState(0)
  const onTime = useCallback((t: number) => setAt(t), [])
  const probe = useQuery<VideoInfo>(tool.id, 'probe', current ? { path: current.path } : null)
  const info = !probe.loading && !probe.error ? probe.data : undefined
  const fitsAlready = info !== undefined && info.size <= options.target * 1e6
  const p = info && !fitsAlready ? plan(info, options) : null
  const preset = !other && [10, 25, 50].includes(options.target) ? String(options.target) : 'other'

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Compress ${plural(files.length, 'video')}` : 'Compress', disabled: !files.length || busy || (files.length === 1 && !p), run: () => void start(options),
        why: !files.length ? 'Add a video first.' : files.length > 1 ? undefined : probe.error ? probe.error.message : fitsAlready ? `This video is already under ${options.target} MB.` : info && !p ? `This video is too long to fit in ${options.target} MB.` : undefined
      }}
      settings={
        <>
          <div className="field">
            <span className="label">Fit under</span>
            <Segmented label="Fit under" value={preset} onChange={(v) => { setOther(v === 'other'); if (v !== 'other') setOptions((o) => ({ ...o, target: Number(v) })) }} options={[['10', '10 MB'], ['25', '25 MB'], ['50', '50 MB'], ['other', 'Other']]} />
            <small className="dim">10 MB suits Discord without Nitro. 25 MB suits most email.</small>
          </div>
          {preset === 'other' && <NumberField label="Largest size" unit="MB" value={options.target} max={20000} onChange={(v) => setOptions((o) => ({ ...o, target: v ?? 1 }))} />}
          <Field label="Picture size" hint="A smaller picture stays sharper when space is tight. Automatic picks the best balance.">
            {(id) => (
              <select id={id} className="input" value={options.res ?? ''} onChange={(e) => setOptions((o) => ({ ...o, res: Number(e.target.value) || null }))}>
                <option value="">Automatic</option>
                {[1080, 720, 480, 360].map((r) => <option key={r} value={r}>{r}p</option>)}
              </select>
            )}
          </Field>
          <Presets toolId={tool.id} options={options} onLoad={(o) => {
            const loaded = compressOptions.safeParse(o)
            if (loaded.success) { setOptions(loaded.data); setOther(false) }
          }} />
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a video to shrink" /> : (
        <>
          {probe.error ? <div className="outcome"><h2 className="display">{probe.error.message}</h2><p>{probe.error.hint}</p></div> : (
            <div className="plate">
              <div className="watch"><Player controls key={current.path} toolId={tool.id} file={current} at={at} onTime={onTime} /></div>
              <dl className="ledger" aria-live="polite">
                <div><dt>Now</dt><dd className="mono">{info ? `${formatBytes(info.size)}, ${formatTime(info.duration, 0)}` : ''}</dd></div>
                <div><dt>After</dt><dd className="mono">{!info ? '' : fitsAlready ? 'Already small enough' : p ? `Under ${options.target} MB` : 'Cannot fit'}</dd></div>
                <div><dt>Picture</dt><dd className="mono">{p ? `${p.width} × ${p.height}, ${Math.round(p.fps)} fps` : info ? `${info.width} × ${info.height}` : ''}</dd></div>
                <div><dt>Expected quality</dt><dd title={p ? ABOUT[p.quality] : undefined}>{p ? `${p.quality}. ${ABOUT[p.quality]}` : ''}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => { setAt(0); useUi.getState().pick(tool.id, f.path) }} />
        </>
      )}
    </ToolFrame>
  )
}
