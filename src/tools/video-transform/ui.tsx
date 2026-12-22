import { useRef, useState } from 'react'
import { bounds, largest, pixels, turned, type Crop } from '../../shared/crop'
import { plural } from '../../shared/format'
import { formatTime } from '../../shared/time'
import { Check, Field, Slider } from '../../renderer/components/controls'
import { CropFrame } from '../../renderer/components/CropFrame'
import { Icon } from '../../renderer/components/Icon'
import { EncodeSettings, NoPlayback, Problem, Transport, useMedia, VideoFit } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { EmptyWell, FileStrip, JobStage, Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import tool from './manifest'
import { transformOptions, changes, PLAIN, resultSize, type TransformOptions } from './options'

const SHAPES = [['whole', 'Whole picture', null], ['free', 'Free', null], ['16:9', 'Widescreen, 16:9', 16 / 9], ['9:16', 'Tall story, 9:16', 9 / 16], ['1:1', 'Square, 1:1', 1], ['4:5', 'Portrait post, 4:5', 4 / 5], ['4:3', '4:3', 4 / 3], ['21:9', 'Cinema, 21:9', 21 / 9]] as const
type Shape = (typeof SHAPES)[number][0]

export default function Transform() {
  const m = useMedia(tool, 'video')
  const player = useRef<PlayerHandle>(null)
  const { files, current, media } = m
  const [o, setO] = useState<TransformOptions>(PLAIN)
  const [shape, setShape] = useState<Shape>('whole')
  const [crop, setCrop] = useState<Crop | null>(null)
  const set = (patch: Partial<TransformOptions>): void => setO((x) => ({ ...x, ...patch }))

  const v = media?.video
  const base = v && turned(v, o.turn)
  const ratio = SHAPES.find(([id]) => id === shape)![2]
  const now = base && shape !== 'whole' ? (crop ?? largest(base, 0, ratio)) : null
  const area = base && now ? pixels(bounds(base, 0), now) : null
  const options: TransformOptions = { ...o, crop: area && { ...area, width: Math.max(2, area.width), height: Math.max(2, area.height) } }
  const size = v && resultSize(v, options)
  const turn = (by: 1 | 3): void => { set({ turn: ((o.turn + by) % 4) as TransformOptions['turn'] }); setCrop(null) }
  const ready = changes(options)

  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length > 1 ? `Change ${plural(files.length, 'video')}` : 'Save the video', disabled: !files.length || m.busy || !ready || !media, why: !files.length ? 'Add a video first.' : m.error ? m.error.message : !ready ? 'Crop, turn or resize it, or choose another speed.' : undefined, run: () => void m.start(options) }}
      settings={
        <>
          <Field label="Crop" hint={files.length > 1 && shape !== 'whole' ? 'The same crop is used for every video, so they must be the same size.' : undefined}>
            {(id) => (
              <select id={id} className="input" value={shape} onChange={(e) => { setShape(e.target.value as Shape); setCrop(null) }}>
                {SHAPES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            )}
          </Field>
          <div className="field">
            <span className="label">Turn</span>
            <div className="turns">
              <button className="btn" aria-label="Turn left" title="Turn left" onClick={() => turn(3)}><Icon path="M5 9a8 8 0 1 1-1 6 M5 4v5h5" size={18} /></button>
              <button className="btn" aria-label="Turn right" title="Turn right" onClick={() => turn(1)}><Icon path="M19 9a8 8 0 1 0 1 6 M19 4v5h-5" size={18} /></button>
              <button className="btn" aria-label="Mirror" title="Mirror" aria-pressed={o.mirror} onClick={() => set({ mirror: !o.mirror })}><Icon path="M12 3v18 M9 7 3 17h6z M15 7l6 10h-6z" size={18} /></button>
              <button className="btn" aria-label="Flip upside down" title="Flip upside down" aria-pressed={o.flip} onClick={() => set({ flip: !o.flip })}><Icon path="M3 12h18 M7 9l10-6v6z M7 15l10 6v-6z" size={18} /></button>
            </div>
          </div>
          <Field label="Size">
            {(id) => (
              <select id={id} className="input" value={o.res ?? ''} onChange={(e) => set({ res: Number(e.target.value) || null })}>
                <option value="">Keep the size</option>
                {[2160, 1440, 1080, 720, 480, 360, 240].map((r) => <option key={r} value={r}>{r}p</option>)}
              </select>
            )}
          </Field>
          <Slider label="Speed" unit="×" min={-2} max={3} step={0.05} decimals={2} value={Math.log2(o.speed)} shown={o.speed} onChange={(x) => set({ speed: Math.round(2 ** x * 20) / 20 })} onReset={() => set({ speed: 1 })} />
          <Check checked={o.sound} onChange={(sound) => set({ sound })} note={o.speed !== 1 ? 'Voices keep their pitch.' : undefined}>Keep the sound</Check>
          <EncodeSettings toolId={tool.id} quality={o.quality} card={o.card} onQuality={(quality) => set({ quality })} onCard={(card) => set({ card })} />
          <Presets toolId={tool.id} options={{ ...o, crop: null }} onLoad={(saved) => { const got = transformOptions.safeParse(saved); if (got.success) setO({ ...got.data, crop: o.crop }) }} />
          <div><button className="btn quiet small" onClick={() => { setO({ ...PLAIN, quality: o.quality, card: o.card }); setShape('whole'); setCrop(null) }}>Start again</button></div>
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add a video to change" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <div className="plate">
              <VideoFit toolId={tool.id} m={m} player={player} turn={o.turn} mirror={o.mirror} flip={o.flip} rate={o.speed} volume={o.sound ? 1 : 0}>
                {({ width, height, scale }) => now && <CropFrame base={{ width, height }} k={scale} crop={now} ratio={ratio} onCrop={setCrop} />}
              </VideoFit>
              <div className="under"><Transport m={m} player={player} />{m.silent && <NoPlayback />}</div>
              <dl className="ledger" aria-live="polite">
                <div><dt>Now</dt><dd className="mono">{v ? `${v.width} × ${v.height}` : ''}</dd></div>
                <div><dt>After</dt><dd className="mono">{size ? `${size.width} × ${size.height}` : ''}</dd></div>
                <div><dt>Length now</dt><dd className="mono">{media ? formatTime(media.duration, 1) : ''}</dd></div>
                <div><dt>Length after</dt><dd className="mono">{media ? formatTime(media.duration / o.speed, 1) : ''}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current.path} onPick={m.pick} />
        </>
      )}
    </ToolFrame>
  )
}
