import { useRef, useState } from 'react'
import { formatBytes, plural } from '../../shared/format'
import { formatTime } from '../../shared/time'
import { codecName } from '../../shared/media'
import { Check, Segmented } from '../../renderer/components/controls'
import { EncodeSettings, NoPlayback, Problem, Transport, useMedia, VideoFit } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import tool from './manifest'
import { convertOptions, describe, plan, type ConvertOptions } from './options'

const ABOUT = { mp4: 'Plays almost everywhere.', mkv: 'Holds anything: every sound track, every kind of subtitle.', webm: 'For websites. Encoding takes the longest.', mov: 'For Apple programs and older editors.' }

export default function Convert() {
  const m = useMedia(tool, 'video')
  const player = useRef<PlayerHandle>(null)
  const [o, setO] = useState<ConvertOptions>({ to: 'mp4', again: false, codec: 'h264', quality: 'good', card: true })
  const set = (patch: Partial<ConvertOptions>): void => setO((x) => ({ ...x, ...patch }))
  const { files, current, media } = m
  const p = media && plan(media, o)
  const pointless = files.length === 1 && current?.ext === o.to && p?.picture === null && p.sounds.every((s) => !s.make)
  const v = media?.video

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length ? `Convert ${plural(files.length, 'video')}` : 'Convert', disabled: !files.length || m.busy || pointless || (files.length === 1 && !media), run: () => void m.start(o),
        why: !files.length ? 'Add a video first.' : files.length === 1 && m.error ? m.error.message : pointless ? `This is already ${o.to.toUpperCase()}. Choose another format, or turn on "Encode it again".` : undefined
      }}
      settings={
        <>
          <div className="field">
            <span className="label">Convert to</span>
            <Segmented label="Convert to" value={o.to} onChange={(to) => set({ to })} options={[['mp4', 'MP4'], ['mkv', 'MKV'], ['webm', 'WebM'], ['mov', 'MOV']]} />
            <small className="dim">{ABOUT[o.to]}</small>
          </div>
          <Check checked={o.again} onChange={(again) => set({ again })} note="Normally, whatever fits the new format is copied. That takes seconds and loses nothing.">Encode it again</Check>
          {(p?.picture || o.again || files.length > 1) && (
            <>
              {o.to !== 'webm' && (
                <div className="field">
                  <span className="label">Picture format</span>
                  <Segmented label="Picture format" value={o.codec} onChange={(codec) => set({ codec })} options={[['h264', 'H.264'], ['hevc', 'H.265']]} />
                  <small className="dim">{o.codec === 'h264' ? 'Opens on every device.' : 'About a third smaller, but some older devices and browsers cannot open it.'}</small>
                </div>
              )}
              <EncodeSettings toolId={tool.id} quality={o.quality} card={o.card} onQuality={(quality) => set({ quality })} onCard={(card) => set({ card })} />
            </>
          )}
          <Presets toolId={tool.id} options={o} onLoad={(saved) => { const got = convertOptions.safeParse(saved); if (got.success) setO(got.data) }} />
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add a video to convert" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <div className="plate">
              <VideoFit toolId={tool.id} m={m} player={player} />
              <div className="under"><Transport m={m} player={player} />{m.silent && <NoPlayback />}</div>
              <dl className="ledger" aria-live="polite">
                <div><dt>Now</dt><dd className="mono">{media ? `${formatBytes(media.size)}, ${formatTime(media.duration, 0)}` : ''}</dd></div>
                <div><dt>Picture</dt><dd>{v && p ? describe(v.codec, p.picture) : ''}</dd></div>
                <div><dt>Sound</dt><dd>{!p ? '' : !p.sounds.length ? 'None' : p.sounds.length === 1 ? describe(p.sounds[0]!.codec, p.sounds[0]!.make) : `${p.sounds.length} tracks, ${p.sounds.some((s) => s.make) ? `to ${codecName(p.sounds.find((s) => s.make)!.make!)}` : 'copied'}`}</dd></div>
                <div><dt>Subtitles</dt><dd>{!p ? '' : p.dropped ? `${p.dropped} left out. Only MKV holds this kind` : p.subtitles.length ? `${plural(p.subtitles.length, 'track')} kept` : 'None'}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={m.pick} />
        </>
      )}
    </ToolFrame>
  )
}
