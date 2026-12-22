import { useEffect, useRef, useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { codecName } from '../../shared/media'
import { formatTime } from '../../shared/time'
import { Field, Segmented, Slider } from '../../renderer/components/controls'
import { NoPlayback, Problem, SoundPlayer, Transport, useMedia, Waveform } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { TimeBox } from '../../renderer/components/TimeBox'
import { Timeline } from '../../renderer/components/Timeline'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import { isTyping } from '../../renderer/lib/keys'
import { useQuery } from '../../renderer/lib/query'
import tool from './manifest'
import { audioOptions, isLossless, POINTS, type AudioOptions } from './options'

const ABOUT = { mp3: 'Plays everywhere.', m4a: 'A little better than MP3 at the same size.', wav: 'Uncompressed, for editing. Large.', flac: 'Loses nothing, at about half the size of WAV.', ogg: 'Free and open. Used by many games.', opus: 'The best sound for the smallest file, on newer players.' }

export default function AudioTool() {
  const m = useMedia(tool, 'sound')
  const player = useRef<PlayerHandle>(null)
  const { files, current, media } = m
  const [o, setO] = useState<AudioOptions>({ to: 'mp3', rate: 192, cut: null, fadeIn: 0, fadeOut: 0, mono: false })
  const set = (patch: Partial<AudioOptions>): void => setO((x) => ({ ...x, ...patch }))
  const [ranges, setRanges] = useState<Record<string, { start: number; end: number }>>({})
  const wave = useQuery<number[]>(tool.id, 'wave', current && media ? { path: current.path, points: POINTS } : null)
  const single = files.length === 1
  const length = media?.duration ?? 0
  const range = (single && current && ranges[current.path]) || { start: 0, end: length }
  const setRange = (start: number, end: number): void => { if (current && single) setRanges((all) => ({ ...all, [current.path]: { start, end } })) }
  const cut = single && media && (range.start > 0.001 || range.end < length - 0.001) ? range : null
  const s = media?.sounds[0]
  const kept = range.end - range.start
  const guess = !s ? null : o.to === 'wav' ? kept * s.rate * (o.mono ? 1 : s.channels) * (s.bits > 16 ? 3 : 2) : o.to === 'flac' ? null : (kept * o.rate * 1000) / 8

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (!media || !single || m.job || isTyping(e.target) || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return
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
      action={{ label: files.length > 1 ? `Convert ${plural(files.length, 'file')}` : cut ? 'Save this part' : 'Convert', disabled: !files.length || m.busy || (single && !media), why: !files.length ? 'Add a sound file first.' : single && m.error ? m.error.message : undefined, run: () => void m.start({ ...o, cut }) }}
      settings={
        <>
          <Field label="Convert to" hint={ABOUT[o.to]}>
            {(id) => (
              <select id={id} className="input" value={o.to} onChange={(e) => set({ to: e.target.value as AudioOptions['to'] })}>
                {(['mp3', 'm4a', 'opus', 'ogg', 'flac', 'wav'] as const).map((f) => <option key={f} value={f}>{{ mp3: 'MP3', m4a: 'M4A (AAC)', opus: 'Opus', ogg: 'OGG (Vorbis)', flac: 'FLAC', wav: 'WAV' }[f]}</option>)}
              </select>
            )}
          </Field>
          {!isLossless(o.to) && (
            <Field label="Quality" hint="More than the original has only makes the file larger.">
              {(id) => (
                <select id={id} className="input" value={o.rate} onChange={(e) => set({ rate: Number(e.target.value) as AudioOptions['rate'] })}>
                  <option value={96}>96 kbps, for speech</option><option value={128}>128 kbps, small</option><option value={192}>192 kbps, good</option><option value={256}>256 kbps, very good</option><option value={320}>320 kbps, the most</option>
                </select>
              )}
            </Field>
          )}
          {single && media && (
            <>
              <TimeBox label="Start" value={range.start} max={range.end - 0.1} onChange={(t) => { setRange(t, range.end); player.current?.seek(t) }} button="Start here" onHere={() => setRange(Math.min(m.at, range.end - 0.1), range.end)} />
              <TimeBox label="End" value={range.end} min={range.start + 0.1} max={length} onChange={(t) => { setRange(range.start, t); player.current?.seek(t) }} button="End here" onHere={() => setRange(range.start, Math.max(m.at, range.start + 0.1))} />
            </>
          )}
          <Slider label="Fade in" unit=" s" min={0} max={10} step={0.5} decimals={1} value={o.fadeIn} onChange={(fadeIn) => set({ fadeIn })} onReset={() => set({ fadeIn: 0 })} />
          <Slider label="Fade out" unit=" s" min={0} max={10} step={0.5} decimals={1} value={o.fadeOut} onChange={(fadeOut) => set({ fadeOut })} onReset={() => set({ fadeOut: 0 })} />
          <Segmented label="Channels" value={o.mono ? 'mono' : 'keep'} onChange={(v) => set({ mono: v === 'mono' })} options={[['keep', 'Keep channels'], ['mono', 'Mono']]} />
          {files.length > 1 && <p className="aside">Trimming works on one file at a time.</p>}
          <Presets toolId={tool.id} options={{ ...o, cut: null }} onLoad={(saved) => { const got = audioOptions.safeParse(saved); if (got.success) setO(got.data) }} />
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add a sound file" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <>
              <div className="cutting">
                <SoundPlayer m={m} ref={player} />
                {media && <Timeline tall duration={length} {...range} at={Math.min(m.at, length)} onRange={setRange} onSeek={(t) => player.current?.seek(t)}><Waveform peaks={wave.loading ? undefined : wave.data} /></Timeline>}
                <Transport m={m} player={player} from={range.start} to={range.end} seek={false}><span className="dim keys"><kbd>Space</kbd> play {single && <><kbd>I</kbd> start here <kbd>O</kbd> end here</>}</span></Transport>
                {m.silent && <NoPlayback sound />}
              </div>
              <dl className="ledger" aria-live="polite">
                <div><dt>Title</dt><dd className="truncate" title={media?.tags.title}>{media ? (media.tags.title || 'No title inside') : ''}</dd></div>
                <div><dt>Now</dt><dd>{media && s ? `${codecName(s.codec)}, ${formatBytes(media.size)}` : ''}</dd></div>
                <div><dt>Length after</dt><dd className="mono">{media ? formatTime(kept, 1) : ''}</dd></div>
                <div><dt>Size after</dt><dd className="mono">{media ? (guess === null ? 'Depends on the sound' : `About ${formatBytes(guess)}`) : ''}</dd></div>
              </dl>
            </>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={m.pick} />
        </>
      )}
    </ToolFrame>
  )
}
