import { useCallback, useEffect, useRef, useState } from 'react'
import { formatTime } from '../../shared/time'
import type { FileInfo } from '../../shared/ipc'
import type { VideoInfo } from '../../shared/video'
import { Segmented } from '../../renderer/components/controls'
import { Icon } from '../../renderer/components/Icon'
import { Player, type PlayerHandle } from '../../renderer/components/Player'
import { TimeBox } from '../../renderer/components/TimeBox'
import { Timeline } from '../../renderer/components/Timeline'
import { EmptyWell, FileStrip, JobStage, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { isTyping } from '../../renderer/lib/keys'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import type { TrimOptions } from './options'

export default function Trimmer() {
  const { files, job, busy, start: run } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const current = files.find((f) => f.path === picked) ?? files[0]
  const [ranges, setRanges] = useState<Record<string, { start: number; end: number }>>({})
  const [mode, setMode] = useState<TrimOptions['mode']>('fast')
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [still, setStill] = useState<string | null>(null)
  const player = useRef<PlayerHandle>(null)

  const probe = useQuery<VideoInfo>(tool.id, 'probe', current ? { path: current.path } : null)
  const info = !probe.loading && !probe.error ? probe.data : undefined
  const strip = useQuery(tool.id, 'strip', current && info ? { path: current.path, count: 16 } : null)
  const range = (current && ranges[current.path]) ?? { start: 0, end: info?.duration ?? 0 }
  const key = useQuery<number>(tool.id, 'key', current && info && mode === 'fast' ? { path: current.path, at: range.start } : null, 200)
  const realStart = mode === 'fast' && !key.loading ? key.data : undefined
  const setRange = (start: number, end: number): void => { if (current) setRanges((all) => ({ ...all, [current.path]: { start, end } })) }
  const onTime = useCallback((t: number) => setAt(t), [])
  const length = range.end - (realStart ?? range.start)

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (!info || job || isTyping(e.target) || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return
      const act = ({ ' ': () => player.current?.toggle(range.start, range.end), i: () => { if (at < range.end - 0.1) setRange(at, range.end) }, o: () => { if (at > range.start + 0.1) setRange(range.start, at) } } as Record<string, () => void>)[e.key.toLowerCase()]
      if (!act || (e.key === ' ' && e.target instanceof HTMLButtonElement)) return
      e.preventDefault()
      act()
    }
  })
  useEffect(() => {
    const on = (e: KeyboardEvent): void => keys.current(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: 'Trim video', disabled: !current || !info || busy || length < 0.04, why: !current ? 'Add a video first.' : probe.error?.message,
        run: () => { if (current) void run({ ...range, mode }, [current]) }
      }}
      settings={current && info && (
        <>
          <TimeBox label="Start" value={range.start} max={range.end - 0.1} onChange={(t) => { setRange(t, range.end); player.current?.seek(t) }} button="Start here" onHere={() => setRange(Math.min(at, range.end - 0.1), range.end)} />
          <TimeBox label="End" value={range.end} min={range.start + 0.1} max={info.duration} onChange={(t) => { setRange(range.start, t); player.current?.seek(t) }} button="End here" onHere={() => setRange(range.start, Math.max(at, range.start + 0.1))} />
          <div className="field">
            <span className="label">How to cut</span>
            <Segmented label="How to cut" value={mode} onChange={setMode} options={[['fast', 'Fast'], ['exact', 'Exact']]} />
            <small className="dim">{mode === 'fast'
              ? 'Copies the video without changing its quality, in seconds. It can only begin at certain points, so it may start a little early.'
              : 'Cuts at the exact picture you choose. It encodes the video again, which takes longer. Subtitles are left out.'}</small>
          </div>
          <dl className="facts">
            <div><dt>Result</dt><dd className="mono">{formatTime(Math.max(0, length), 1)}</dd></div>
            {realStart !== undefined && range.start - realStart > 0.02 && <div><dt>Really starts at</dt><dd className="mono">{formatTime(realStart, 2)}</dd></div>}
          </dl>
        </>
      )}
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !current ? <EmptyWell tool={tool} title="Add a video to trim" /> : (
        <>
          {probe.error ? <div className="outcome"><h2 className="display">{probe.error.message}</h2><p>{probe.error.hint}</p></div> : (
            <div className="cutting">
              <Player key={current.path} ref={player} toolId={tool.id} file={current} at={at} onTime={onTime} onPlaying={setPlaying} onStill={() => setStill(current.path)} />
              <div className="transport">
                <button className="btn" aria-label={playing ? 'Pause' : 'Play the part you keep'} title="Space" disabled={!info || still === current.path} onClick={() => player.current?.toggle(range.start, range.end)}>
                  <Icon path={playing ? 'M8 5v14 M16 5v14' : 'M7 4l13 8-13 8z'} size={16} />{playing ? 'Pause' : 'Play'}
                </button>
                <span className="mono">{formatTime(at, 2)}</span>
                <span className="dim keys"><kbd>Space</kbd> play <kbd>I</kbd> start here <kbd>O</kbd> end here</span>
              </div>
              {info && <Timeline duration={info.duration} {...range} at={Math.min(at, info.duration)} frames={strip.loading ? NONE : strip.files} realStart={realStart} onRange={setRange} onSeek={(t) => player.current?.seek(t)} />}
            </div>
          )}
          {files.length > 1 && <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => { setAt(0); useUi.getState().pick(tool.id, f.path) }} />}
        </>
      )}
    </ToolFrame>
  )
}
const NONE: FileInfo[] = []
