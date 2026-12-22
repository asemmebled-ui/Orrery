import { useEffect, useRef, useState } from 'react'
import { plural, shortenName } from '../../shared/format'
import type { FileInfo, JobError } from '../../shared/ipc'
import { Segmented, Slider } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { NoPlayback, Problem, SoundPlayer, Transport, useMedia, Waveform } from '../../renderer/components/Media'
import type { PlayerHandle } from '../../renderer/components/Player'
import { EmptyWell, JobStage, pickInto, Presets, ToolFrame } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'
import { levelOptions, plan, SILENT, type LevelOptions, type Loudness } from './options'

const GOALS = { '-14': 'What YouTube and Spotify play at.', '-16': 'What podcasts aim for. A good choice for speech.', '-23': 'The rule for television in Europe. Quite soft.' } as const
/** The gauge runs from here to zero. */
const LOW = -48
const share = (v: number): string => `${Math.min(100, Math.max(0, ((v - LOW) / -LOW) * 100))}%`

export default function Normaliser() {
  const m = useMedia(tool, 'sound')
  const player = useRef<PlayerHandle>(null)
  const { files, current, media } = m
  const [o, setO] = useState<LevelOptions>({ target: -14, peak: -1 })
  const [other, setOther] = useState(false)
  const wave = useQuery<number[]>(tool.id, 'wave', current && media ? { path: current.path, points: 1400 } : null)
  const [levels, setLevels] = useState<Record<string, Loudness | JobError>>({})
  const known = current && levels[current.path]
  const l = known && 'loudness' in known ? known : undefined
  const p = l && l.loudness > SILENT ? plan(l, o) : null
  const goal = !other && String(o.target) in GOALS ? (String(o.target) as keyof typeof GOALS) : 'other'

  return (
    <ToolFrame
      tool={tool}
      action={{ label: files.length ? `Level ${plural(files.length, 'file')}` : 'Set the level', disabled: !files.length || m.busy || (files.length === 1 && !media), why: !files.length ? 'Add a sound or video file first.' : files.length === 1 && m.error ? m.error.message : undefined, run: () => void m.start(o) }}
      settings={
        <>
          <div className="field">
            <span className="label">Bring to</span>
            <Segmented label="Bring to" value={goal} onChange={(v) => { setOther(v === 'other'); if (v !== 'other') setO((x) => ({ ...x, target: Number(v) })) }} options={[['-14', 'Music'], ['-16', 'Speech'], ['-23', 'TV'], ['other', 'Other']]} />
            <small className="dim">{goal === 'other' ? 'Closer to zero is louder. Very loud goals flatten the sound.' : GOALS[goal]}</small>
          </div>
          {goal === 'other' && <Slider label="Loudness" unit=" LUFS" min={-36} max={-8} value={o.target} onChange={(target) => setO((x) => ({ ...x, target }))} />}
          <Slider label="Highest peak" unit=" dB" min={-6} max={-0.5} step={0.5} decimals={1} value={o.peak} onChange={(peak) => setO((x) => ({ ...x, peak }))} onReset={() => setO((x) => ({ ...x, peak: -1 }))} />
          <Presets toolId={tool.id} options={{ ...o }} onLoad={(saved) => { const got = levelOptions.safeParse(saved); if (got.success) { setO(got.data); setOther(false) } }} />
          <p className="aside">Loudness is measured the way ears hear it, in LUFS, not by the highest peak. In a video, only the sound is changed.</p>
        </>
      }
    >
      {m.job ? <JobStage job={m.job} onReset={m.reset} /> : !current ? <EmptyWell tool={tool} title="Add sound or video files" /> : (
        <>
          {m.error ? <Problem error={m.error} /> : (
            <div className="wave-stage">
              <SoundPlayer m={m} ref={player} />
              <Waveform peaks={wave.loading ? undefined : wave.data} gain={p ? 10 ** (p.gain / 20) : undefined} limit={10 ** (o.peak / 20)} />
              <Transport m={m} player={player} />
              {m.silent && <NoPlayback sound />}
              <p className="aside" aria-live="polite">{known && 'message' in known ? known.message : !l ? 'Measuring how loud it is.' : !p ? 'This is silent, so there is nothing to bring to a level.' : `${Math.abs(p.gain) < 0.3 ? 'It is already at this level.' : `It will be turned ${p.gain > 0 ? 'up' : 'down'} by ${Math.abs(p.gain).toFixed(1)} dB.`}${p.squeeze ? ' The loudest moments are held back so they do not crackle.' : ' Nothing else about the sound changes.'} You hear the original here.`}</p>
            </div>
          )}
          <ul className="levels" aria-label="Files">
            {files.map((f) => <Row key={f.path} file={f} target={o.target} current={f === current} onPick={() => m.pick(f)} onLevel={setLevels} />)}
            <li><button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button></li>
          </ul>
        </>
      )}
    </ToolFrame>
  )
}

function Row({ file, target, current, onPick, onLevel }: { file: FileInfo; target: number; current: boolean; onPick: () => void; onLevel: (change: (all: Record<string, Loudness | JobError>) => Record<string, Loudness | JobError>) => void }) {
  const got = useQuery<Loudness>(tool.id, 'measure', { path: file.path })
  const answer = got.loading ? undefined : (got.error ?? got.data)
  useEffect(() => { if (answer) onLevel((all) => ({ ...all, [file.path]: answer })) }, [answer, file.path, onLevel])
  const now = !got.loading && !got.error ? got.data?.loudness : undefined
  const silent = now !== undefined && now <= SILENT
  return (
    <li data-current={current}>
      <button className="pick truncate" title={file.path} onClick={onPick}>{shortenName(file.name, 30)}</button>
      <span className="gauge" aria-hidden="true">
        {now !== undefined && !silent && <i data-kind="way" style={{ left: share(Math.min(now, target)), right: `calc(100% - ${share(Math.max(now, target))})` }} />}
        {now !== undefined && !silent && <i style={{ left: share(now) }} />}
        <i data-kind="goal" style={{ left: share(target) }} />
      </span>
      <span className="mono">{got.error ? 'Cannot be read' : now === undefined ? 'Measuring' : silent ? 'Silent' : `${now.toFixed(1)} to ${target} LUFS`}</span>
      <button className="icon-btn" aria-label={`Remove ${file.name}`} title="Remove from the list" onClick={() => useUi.getState().removeToolFile(tool.id, file.path)}><Icon path={GLYPH.close} size={14} /></button>
    </li>
  )
}
