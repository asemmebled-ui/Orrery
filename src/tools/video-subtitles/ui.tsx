import { useRef, useState } from 'react'
import { plural, shortenName } from '../../shared/format'
import { ENCODINGS, plain, shifted, type Cue, type SubKind } from '../../shared/subs'
import { formatTime } from '../../shared/time'
import { Check, Colour, Field, Segmented, Slider } from '../../renderer/components/controls'
import { EncodeSettings, NoPlayback, Problem, Transport, useMedia, VideoFit } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { EmptyWell, FileStrip, JobStage, pickInto, ToolFrame } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import tool from './manifest'
import { isSubFile, LANGUAGES, type SubtitleOptions } from './options'

export default function Subtitles() {
  const m = useMedia(tool, 'video', (f) => !isSubFile(f.name))
  const player = useRef<PlayerHandle>(null)
  const { files, mine, current, media } = m
  const [o, setO] = useState<SubtitleOptions>({ how: 'track', language: 'eng', encoding: 'auto', shift: 0, look: { size: 0.055, colour: '#ffffff', edge: 'outline', place: 'bottom', bold: false }, quality: 'good', card: true })
  const set = (patch: Partial<SubtitleOptions>): void => setO((x) => ({ ...x, ...patch }))
  const style = (patch: Partial<SubtitleOptions['look']>): void => setO((x) => ({ ...x, look: { ...x.look, ...patch } }))
  const words = files.findLast((f) => isSubFile(f.name))
  const got = useQuery<{ kind: SubKind; cues: Cue[] }>(tool.id, 'cues', words ? { path: words.path, encoding: o.encoding } : null)
  const read = !got.loading && !got.error ? got.data : undefined
  const cues = read ? shifted(read.cues, o.shift) : []
  const shown = cues.filter((c) => m.at >= c.start && m.at < c.end)
  const own = read?.kind === 'ass'
  const next = cues.find((c) => c.start > m.at + 0.02)
  const before = cues.findLast((c) => c.start < m.at - 0.02)
  const { look } = o

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: o.how === 'track' ? 'Add the subtitles' : 'Burn in the subtitles', disabled: !current || !words || !media || !read || m.busy,
        why: !current ? 'Add a video first.' : m.error ? m.error.message : !words ? 'Add a subtitle file.' : got.error ? got.error.message : undefined, run: () => { if (current && words) void m.start(o, [current, words]) }
      }}
      settings={
        <>
          <div className="field">
            <span className="label">Add them</span>
            <Segmented label="Add them" value={o.how} onChange={(how) => set({ how })} options={[['track', 'As a track'], ['burn', 'Burned in']]} />
            <small className="dim">{o.how === 'track' ? 'Can be turned on and off in the player. Takes seconds, and the picture is not touched.' : 'Part of the picture, so they show everywhere, even in chats. They cannot be turned off.'}</small>
          </div>
          {o.how === 'track' ? (
            <Field label="Language">
              {(id) => <select id={id} className="input" value={o.language} onChange={(e) => set({ language: e.target.value })}>{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>}
            </Field>
          ) : own ? <p className="aside">This file brings its own fonts, colours and places, and they are kept. The preview here is plainer than the result.</p> : (
            <>
              <Slider label="Size" unit="%" min={2} max={15} step={0.5} decimals={1} value={look.size * 100} onChange={(v) => style({ size: v / 100 })} onReset={() => style({ size: 0.055 })} />
              <Colour label="Colour" value={look.colour} onChange={(colour) => style({ colour })} />
              <div className="field">
                <span className="label">Edge</span>
                <Segmented label="Edge" value={look.edge} onChange={(edge) => style({ edge })} options={[['outline', 'Outline'], ['box', 'Dark box'], ['none', 'None']]} />
              </div>
              <Segmented label="Place" value={look.place} onChange={(place) => style({ place })} options={[['bottom', 'Bottom'], ['top', 'Top']]} />
              <Check checked={look.bold} onChange={(bold) => style({ bold })}>Bold</Check>
            </>
          )}
          <Slider label="Show them later" unit=" s" min={-10} max={10} step={0.1} decimals={1} value={o.shift} onChange={(shift) => set({ shift })} onReset={() => set({ shift: 0 })} />
          <Field label="Alphabet" hint="Change this if the letters look wrong.">
            {(id) => <select id={id} className="input" value={o.encoding} onChange={(e) => set({ encoding: e.target.value as SubtitleOptions['encoding'] })}>{ENCODINGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>}
          </Field>
          {o.how === 'burn' && <EncodeSettings toolId={tool.id} quality={o.quality} card={o.card} onQuality={(quality) => set({ quality })} onCard={(card) => set({ card })} />}
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !files.length ? <EmptyWell tool={tool} title="Add a video and its subtitles" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : !current ? <div className="outcome"><h2 className="display">Now add the video</h2><p>The subtitles are ready. They need a video to go with.</p><button className="btn" onClick={() => void pickInto(tool)}>Choose the video</button></div> : (
            <div className="plate">
              <VideoFit toolId={tool.id} m={m} player={player}>
                {({ height, scale }) => shown.length > 0 && <Said text={plain(shown.map((c) => c.text).join('\n'))} look={o.how === 'burn' && !own ? look : { ...look, size: 0.055, colour: '#ffffff', edge: 'outline', place: 'bottom', bold: false }} height={height * scale} />}
              </VideoFit>
              {!words && <div className="needs"><span>Now add the subtitles, as an SRT, VTT or ASS file.</span><button className="btn small" onClick={() => void pickInto(tool)}>Choose the file</button></div>}
              {got.error && <div className="needs" role="alert"><span><b>{got.error.message}</b> {got.error.hint}</span></div>}
              <div className="under">
                <Transport m={m} player={player}>
                  <button className="btn small" disabled={!media || !before} onClick={() => player.current?.seek(before!.start + 0.01)}>Line before</button>
                  <button className="btn small" disabled={!media || !next} onClick={() => player.current?.seek(next!.start + 0.01)}>Next line</button>
                </Transport>
                {m.silent && <NoPlayback />}
              </div>
              <dl className="ledger">
                <div><dt>Subtitles</dt><dd title={words?.name}>{words ? shortenName(words.name, 26) : 'None yet'}</dd></div>
                <div><dt>Lines</dt><dd className="mono">{read ? read.cues.length : ''}</dd></div>
                <div><dt>First line</dt><dd className="mono">{cues[0] ? formatTime(cues[0].start, 1) : ''}</dd></div>
                <div><dt>Already inside</dt><dd>{media ? (media.subtitles.length ? `${plural(media.subtitles.length, 'track')}, kept` : 'None') : ''}</dd></div>
              </dl>
            </div>
          )}
          <FileStrip tool={tool} files={files} current={current?.path} onPick={(f) => { if (mine.includes(f)) m.pick(f) }} />
        </>
      )}
    </ToolFrame>
  )
}

/** Libass measures letters from their highest point to their lowest, and a browser does not. */
const AS_BROWSER = 1 / 1.149
function Said({ text, look, height }: { text: string; look: SubtitleOptions['look']; height: number }) {
  const px = look.size * height * AS_BROWSER
  const edge = Math.max(1, look.size * height * 0.075)
  return (
    <div className="said" data-place={look.place} style={{ fontSize: px, color: look.colour, fontWeight: look.bold ? 700 : 400 }}>
      <span style={look.edge === 'outline' ? { WebkitTextStroke: `${edge * 2}px var(--caption-edge)`, paintOrder: 'stroke fill' } : look.edge === 'box' ? { background: 'var(--caption-box)', padding: `${px * 0.18}px` } : undefined}>{text}</span>
    </div>
  )
}
