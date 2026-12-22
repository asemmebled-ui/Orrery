import { useEffect, useRef, useState } from 'react'
import { AUDIO, VIDEO } from '../../shared/extensions'
import { plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { codecName, type Media } from '../../shared/media'
import { formatTime } from '../../shared/time'
import { Check, NumberField, Segmented, Slider } from '../../renderer/components/controls'
import { NoPlayback, Problem, Transport, useMedia, VideoFit } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { EmptyWell, FileStrip, JobStage, ToolFrame } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { call } from '../../renderer/lib/store'
import tool from './manifest'
import type { SoundtrackOptions } from './options'

const FORMAT_NOTE = { same: 'Copies the sound exactly as it is. Nothing is lost.', mp3: 'Plays everywhere.', m4a: 'A little better than MP3 at the same size.', wav: 'Uncompressed, for editing. Large.', flac: 'Loses nothing, at about half the size of WAV.' }

export default function Soundtrack() {
  const m = useMedia(tool, 'video')
  const player = useRef<PlayerHandle>(null)
  const { files, current, media } = m
  const [o, setO] = useState<SoundtrackOptions>({ make: 'extract', format: 'same', sound: null, mix: false, ownVolume: 1, newVolume: 1, loop: false, delay: 0 })
  const [sound, setSound] = useState<FileInfo | null>(null)
  const set = (patch: Partial<SoundtrackOptions>): void => setO((x) => ({ ...x, ...patch }))
  const extra = useQuery<Media>(tool.id, 'media', sound ? { path: sound.path, need: 'sound' } : null)
  const own = media?.sounds[0]
  const adding = o.make === 'replace'
  const short = adding && !o.loop && media && extra.data && extra.data.duration + o.delay < media.duration - 0.3
  const choose = async (): Promise<void> => {
    const got = await call('files:pick', { extensions: [...AUDIO, ...VIDEO], multiple: false })
    if (got?.[0]) { setSound(got[0]); set({ sound: got[0].path }) }
  }
  const why = !files.length ? 'Add a video first.' : m.error ? m.error.message : adding && !sound ? 'Choose the new sound first.' : adding && extra.error ? 'The new sound could not be read.' : !adding && media && !own ? 'This video has no sound.' : undefined
  const thing = plural(files.length, 'video')

  return (
    <ToolFrame
      tool={tool}
      action={{ label: o.make === 'extract' ? 'Take the sound out' : o.make === 'mute' ? `Silence ${files.length ? thing : 'the video'}` : 'Save with the new sound', disabled: m.busy || why !== undefined, why, run: () => void m.start(o) }}
      settings={
        <>
          <div className="field">
            <span className="label">Do this</span>
            <Segmented label="Do this" value={o.make} onChange={(make) => set({ make })} options={[['extract', 'Extract'], ['replace', 'Replace'], ['mute', 'Remove']]} />
          </div>
          {o.make === 'extract' && (
            <div className="field">
              <span className="label">Save as</span>
              <select className="input" aria-label="Save as" value={o.format} onChange={(e) => set({ format: e.target.value as SoundtrackOptions['format'] })}>
                <option value="same">{own ? `As it is, ${codecName(own.codec)}` : 'As it is'}</option>
                <option value="mp3">MP3</option><option value="m4a">M4A</option><option value="wav">WAV</option><option value="flac">FLAC</option>
              </select>
              <small className="dim">{FORMAT_NOTE[o.format]}</small>
            </div>
          )}
          {o.make === 'mute' && <p className="aside">The picture is copied as it is, so nothing is lost.</p>}
          {adding && (
            <>
              <div className="field">
                <span className="label">New sound</span>
                <div className="setting-row"><span className="truncate">{sound ? shortenName(sound.name, 24) : 'None yet'}</span><button className="btn small" onClick={() => void choose()}>Choose</button></div>
                <small className="dim">{extra.error ? extra.error.message : extra.data && sound ? `${formatTime(extra.data.duration, 0)} long.${short ? ' It ends before the video does.' : ''}` : 'A song, a recording, or another video.'}</small>
              </div>
              <Slider label="Its volume" unit="%" min={0} max={200} value={Math.round(o.newVolume * 100)} onChange={(v) => set({ newVolume: v / 100 })} onReset={() => set({ newVolume: 1 })} />
              <NumberField label="Begin after" unit="seconds" min={0} max={Math.max(0, Math.floor((media?.duration ?? 1) - 0.1))} value={o.delay} onChange={(v) => set({ delay: v ?? 0 })} />
              <Check checked={o.loop} onChange={(loop) => set({ loop })}>Repeat it until the video ends</Check>
              <Check checked={o.mix} onChange={(mix) => set({ mix })}>Keep the video's own sound too</Check>
              {o.mix && <Slider label="Own volume" unit="%" min={0} max={200} value={Math.round(o.ownVolume * 100)} onChange={(v) => set({ ownVolume: v / 100 })} onReset={() => set({ ownVolume: 1 })} />}
            </>
          )}
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add a video" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <div className="plate">
              <VideoFit toolId={tool.id} m={m} player={player} volume={o.make === 'mute' ? 0 : adding ? (o.mix ? o.ownVolume : 0) : 1} />
              {adding && sound && <Beside sound={sound} playing={m.playing} at={m.at - o.delay} loop={o.loop} volume={o.newVolume} />}
              <div className="under"><Transport m={m} player={player} />{m.silent && <NoPlayback />}</div>
              <dl className="ledger">
                <div><dt>Length</dt><dd className="mono">{media ? formatTime(media.duration, 0) : ''}</dd></div>
                <div><dt>Its sound</dt><dd>{!media ? '' : own ? codecName(own.codec) : 'None'}</dd></div>
                <div><dt>Channels</dt><dd className="mono">{own ? ({ 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' }[own.channels] ?? own.channels) : ''}</dd></div>
                <div><dt>Tracks</dt><dd className="mono">{media ? `${media.sounds.length}${media.sounds.length > 1 && o.make === 'extract' ? ', the first is used' : ''}` : ''}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={m.pick} />
        </>
      )}
    </ToolFrame>
  )
}

/** Plays the new sound in step with the picture, so the mix can be heard before it is made. */
function Beside({ sound, playing, at, loop, volume }: { sound: FileInfo; playing: boolean; at: number; loop: boolean; volume: number }) {
  const audio = useRef<HTMLAudioElement>(null)
  useEffect(() => { if (audio.current) audio.current.volume = Math.min(1, volume) }, [volume])
  useEffect(() => {
    const a = audio.current
    if (!a) return
    const whole = Number.isFinite(a.duration) ? a.duration : 0
    const want = loop && whole ? at % whole : at
    if (!playing || at < 0 || (whole && want >= whole)) { if (!a.paused) a.pause(); return }
    if (Math.abs(a.currentTime - want) > 0.25) a.currentTime = want
    if (a.paused) void a.play().catch(() => {})
  }, [playing, at, loop])
  return <audio ref={audio} src={sound.url} preload="auto" />
}
