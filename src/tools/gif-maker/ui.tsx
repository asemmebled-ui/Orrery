import { useEffect, useRef, useState } from 'react'
import { bounds, largest, pixels, type Crop } from '../../shared/crop'
import { formatBytes } from '../../shared/format'
import { formatTime } from '../../shared/time'
import { Check, Field, NumberField, Segmented } from '../../renderer/components/controls'
import { CropFrame } from '../../renderer/components/CropFrame'
import { NoPlayback, Problem, Transport, useMedia, VideoFit } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { TimeBox } from '../../renderer/components/TimeBox'
import { Timeline } from '../../renderer/components/Timeline'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import { isTyping } from '../../renderer/lib/keys'
import { useQuery } from '../../renderer/lib/query'
import tool from './manifest'
import { gifLook, gifHeight, LONGEST, RATES, type GifOptions } from './options'

const SHAPES = [['whole', 'Whole picture', null], ['free', 'Free', null], ['1:1', 'Square, 1:1', 1], ['4:3', '4:3', 4 / 3], ['16:9', 'Widescreen, 16:9', 16 / 9], ['9:16', 'Tall, 9:16', 9 / 16]] as const
type Shape = (typeof SHAPES)[number][0]
const NONE: never[] = []

export default function Gif() {
  const m = useMedia(tool, 'video')
  const player = useRef<PlayerHandle>(null)
  const { files, current, media } = m
  const [ranges, setRanges] = useState<Record<string, { start: number; end: number }>>({})
  const [crops, setCrops] = useState<Record<string, Crop>>({})
  const [shape, setShape] = useState<Shape>('whole')
  const [wide, setWide] = useState<number | null>(null)
  const [fps, setFps] = useState(12.5)
  const [mix, setMix] = useState<GifOptions['mix']>('pattern')
  const [loop, setLoop] = useState(true)
  const [view, setView] = useState<'video' | 'gif'>('video')

  const v = media?.video
  const ratio = SHAPES.find(([id]) => id === shape)![2]
  const range = (current && ranges[current.path]) ?? { start: 0, end: Math.min(3, media?.duration ?? 3) }
  const setRange = (start: number, end: number): void => { if (current) setRanges((all) => ({ ...all, [current.path]: { start, end } })) }
  const crop = v && shape !== 'whole' ? ((current && crops[current.path]) ?? largest(v, 0, ratio)) : null
  const cut = v && crop ? pixels(bounds(v, 0), crop) : null
  const area = cut && { ...cut, width: Math.max(2, cut.width), height: Math.max(2, cut.height) }
  const from = area ?? v ?? { width: 480, height: 270 }
  const width = Math.min(wide ?? 480, from.width, 1920)
  const length = range.end - range.start
  const long = length > LONGEST + 0.01
  const options: GifOptions = { ...range, width: Math.max(16, width), fps, crop: area, mix, loop }
  const sample = useQuery<{ size: number; whole: boolean; guess: number }>(tool.id, 'sample', current && v && !long && view === 'gif' && !m.job ? { path: current.path, ...options } : null, 500)
  const strip = useQuery(tool.id, 'strip', current && media ? { path: current.path, count: 16 } : null)

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (!media || m.job || isTyping(e.target) || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'i' && m.at < range.end - 0.1) setRange(m.at, range.end)
      if (e.key === 'o' && m.at > range.start + 0.1) setRange(range.start, m.at)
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
      action={{ label: 'Make the GIF', disabled: !media || m.busy || long, why: !current ? 'Add a video first.' : m.error ? m.error.message : long ? `A GIF can be up to ${LONGEST} seconds here. Choose a shorter part.` : undefined, run: () => { if (current) void m.start(options, [current]) } }}
      settings={media && v && (
        <>
          <TimeBox label="Start" value={range.start} max={range.end - 0.1} onChange={(t) => { setRange(t, range.end); player.current?.seek(t) }} button="Start here" onHere={() => setRange(Math.min(m.at, range.end - 0.1), range.end)} />
          <TimeBox label="End" value={range.end} min={range.start + 0.1} max={media.duration} onChange={(t) => { setRange(range.start, t); player.current?.seek(t) }} button="End here" onHere={() => setRange(range.start, Math.max(m.at, range.start + 0.1))} />
          <div className="pair">
            <NumberField label="Width" unit="px" min={16} max={Math.min(1920, from.width)} value={width} onChange={(n) => setWide(n ?? 16)} />
            <span />
            <Field label="Pictures a second">
              {(id) => <select id={id} className="input" value={fps} onChange={(e) => setFps(Number(e.target.value))}>{RATES.map((r) => <option key={r} value={r}>{Number(r.toFixed(1))}</option>)}</select>}
            </Field>
          </div>
          <Field label="Crop">
            {(id) => (
              <select id={id} className="input" value={shape} onChange={(e) => { setShape(e.target.value as Shape); setCrops({}); setView('video') }}>
                {SHAPES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            )}
          </Field>
          <div className="field">
            <span className="label">Missing colours</span>
            <Segmented label="Missing colours" value={mix} onChange={setMix} options={[['pattern', 'Pattern'], ['smooth', 'Smooth'], ['none', 'Flat']]} />
            <small className="dim">{{ pattern: 'A fine, steady pattern. Best for most clips.', smooth: 'Softest shading, and the largest file.', none: 'Smallest file. Best for drawings and screen recordings.' }[mix]}</small>
          </div>
          <Check checked={loop} onChange={setLoop}>Repeat for ever</Check>
          <Presets toolId={tool.id} options={{ width, fps, mix, loop }} onLoad={(saved) => { const got = gifLook.safeParse(saved); if (got.success) { setWide(got.data.width); setFps(got.data.fps); setMix(got.data.mix); setLoop(got.data.loop) } }} />
        </>
      )}
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add a video to turn into a GIF" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <>
              {view === 'video' ? (
                <VideoFit toolId={tool.id} m={m} player={player} volume={0}>
                  {({ width: w, height: h, scale }) => crop && <CropFrame base={{ width: w, height: h }} k={scale} crop={crop} ratio={ratio} onCrop={(c) => setCrops((all) => ({ ...all, [current.path]: c }))} />}
                </VideoFit>
              ) : (
                <div className="gif-view" data-loading={sample.loading} aria-live="polite">
                  {sample.error ? <p>{sample.error.message}</p> : sample.files[0] ? <img src={sample.files[0].url} alt="The GIF" /> : <p className="dim">Drawing the GIF</p>}
                </div>
              )}
              {media && (
                <div className="under">
                  <Transport m={m} player={player} from={range.start} to={range.end} seek={false}>
                    <Segmented label="Show" value={view} onChange={setView} options={[['video', 'Video'], ['gif', 'GIF']]} />
                    <span className="dim keys"><kbd>Space</kbd> play <kbd>I</kbd> start here <kbd>O</kbd> end here</span>
                  </Transport>
                  <Timeline duration={media.duration} {...range} at={Math.min(m.at, media.duration)} frames={strip.loading ? NONE : strip.files} onRange={setRange} onSeek={(t) => player.current?.seek(t)} />
                  {m.silent && <NoPlayback />}
                </div>
              )}
              <dl className="ledger" aria-live="polite">
                <div><dt>Length</dt><dd className="mono">{formatTime(Math.max(0, length), 1)}</dd></div>
                <div><dt>Size</dt><dd className="mono">{v ? `${options.width} × ${gifHeight(from, options.width)}` : ''}</dd></div>
                <div><dt>Pictures</dt><dd className="mono">{Math.max(1, Math.round(length * fps))}</dd></div>
                <div><dt>File</dt><dd className="mono">{view === 'video' ? 'Choose GIF to see' : sample.loading || !sample.data ? '' : sample.data.whole ? formatBytes(sample.data.size) : `About ${formatBytes(sample.data.guess)}`}</dd></div>
              </dl>
            </>
          )}
          {files.length > 1 && <FileStrip tool={tool} files={files} current={current.path} onPick={m.pick} />}
        </>
      )}
    </ToolFrame>
  )
}
