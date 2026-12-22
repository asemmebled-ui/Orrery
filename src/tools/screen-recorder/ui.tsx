import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { bounds, largest, pixels, type Crop } from '../../shared/crop'
import { formatBytes } from '../../shared/format'
import type { Leftover, Source } from '../../shared/record'
import { formatTime } from '../../shared/time'
import { Check, Field, Segmented } from '../../renderer/components/controls'
import { CropFrame } from '../../renderer/components/CropFrame'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { EncodeSettings } from '../../renderer/components/Media'
import { PictureFit } from '../../renderer/components/Picture'
import { JobStage, Presets, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { elapsed, pauseRecording, saveRecording, soundLevel, startRecording, stopRecording, useRecording } from '../../renderer/lib/recording'
import { call, useUi } from '../../renderer/lib/store'
import tool from './manifest'

type What = 'screen' | 'region' | 'window'
const NO_MIC = 'none'

const recordLook = z.object({ sound: z.boolean(), fps: z.union([z.literal(30), z.literal(60)]), quality: z.enum(['high', 'good', 'small']), card: z.boolean(), wait: z.boolean(), hide: z.boolean() })

export default function ScreenRecorder() {
  const { job } = useTool(tool)
  const phase = useRecording((s) => s.phase)
  const [sources, setSources] = useState<Source[] | null>(null)
  const [what, setWhat] = useState<What>('screen')
  const [looked, setLooked] = useState({ screen: false, window: false })
  const [picked, setPicked] = useState<string | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [mics, setMics] = useState<{ id: string; name: string }[]>([])
  const [mic, setMic] = useState(NO_MIC)
  const [o, setO] = useState({ sound: false, fps: 30 as 30 | 60, quality: 'good' as 'high' | 'good' | 'small', card: true, wait: true, hide: true })
  const set = (patch: Partial<typeof o>): void => setO((x) => ({ ...x, ...patch }))
  const [left, setLeft] = useState<Leftover[]>([])

  const kind = what === 'window' ? 'window' : 'screen'
  const look = useCallback(async () => {
    const [found, lost] = await Promise.all([call('record:sources', kind), call('record:leftovers')])
    setSources((old) => [...(old ?? []).filter((s) => s.kind !== kind), ...(found ?? [])])
    setLooked((l) => ({ ...l, [kind]: true }))
    setLeft(lost ?? [])
  }, [kind])
  const idle = phase === 'idle'
  useEffect(() => {
    if (!idle || job) return
    // Windows holds everything up while it copies a large screen, so the page is drawn first.
    const t = setTimeout(() => void look(), 60)
    const list = (): void => void navigator.mediaDevices.enumerateDevices().then((all) => setMics(all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications').map((d) => ({ id: d.deviceId, name: d.label || 'Microphone' }))), () => {})
    list()
    navigator.mediaDevices.addEventListener('devicechange', list)
    return () => { clearTimeout(t); navigator.mediaDevices.removeEventListener('devicechange', list) }
  }, [idle, job, look])

  const choices = (sources ?? []).filter((s) => s.kind === kind)
  const source = choices.find((s) => s.id === picked) ?? (kind === 'screen' ? choices[0] : undefined)
  const size = source && { width: source.width, height: source.height }
  const area = size && what === 'region' ? (crop ?? { ...largest(size, 0, null), w: size.width * 0.6, h: size.height * 0.6 }) : null

  const run = (): void => {
    if (!source || !size) return
    const p = area && pixels(bounds(size, 0), area)
    void startRecording({
      source, region: p ? { x: p.left / size.width, y: p.top / size.height, w: p.width / size.width, h: p.height / size.height } : null,
      sound: o.sound, mic: mic === NO_MIC ? null : mic, fps: o.fps, quality: o.quality, card: o.card, wait: o.wait ? 3 : 0, hide: o.hide
    })
  }

  return (
    <ToolFrame
      tool={tool}
      action={idle || phase === 'saving' ? { label: 'Start recording', disabled: !source || phase === 'saving' || job?.status === 'running' || job?.status === 'queued', why: !source && looked[kind] ? (kind === 'window' ? 'Choose a window first.' : 'No screen could be found.') : undefined, run } : { label: phase === 'running' || phase === 'paused' ? 'Stop and save' : 'Cancel', disabled: phase === 'starting', run: stopRecording }}
      settings={idle && (
        <>
          <div className="field">
            <span className="label">Record</span>
            <Segmented label="Record" value={what} onChange={(v) => { setWhat(v); setPicked(null) }} options={[['screen', 'Screen'], ['region', 'Region'], ['window', 'Window']]} />
          </div>
          <Check checked={o.sound} onChange={(sound) => set({ sound })} note="Everything you can hear from the speakers.">The PC's sound</Check>
          <Field label="Microphone">
            {(id) => (
              <select id={id} className="input" value={mic} onChange={(e) => setMic(e.target.value)}>
                <option value={NO_MIC}>Off</option>
                {mics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}
          </Field>
          <div className="field">
            <span className="label">Pictures a second</span>
            <Segmented label="Pictures a second" value={String(o.fps) as '30' | '60'} onChange={(v) => set({ fps: Number(v) as 30 | 60 })} options={[['30', '30'], ['60', '60, for games']]} />
          </div>
          <EncodeSettings toolId={tool.id} quality={o.quality} card={o.card} onQuality={(quality) => set({ quality })} onCard={(card) => set({ card })} />
          <Check checked={o.wait} onChange={(wait) => set({ wait })}>Count down from three</Check>
          <Check checked={o.hide} onChange={(hide) => set({ hide })} note="Orrery is left out of the picture either way.">Minimise Orrery first</Check>
          <Presets toolId={tool.id} options={{ ...o }} onLoad={(saved) => { const got = recordLook.safeParse(saved); if (got.success) setO(got.data) }} />
        </>
      )}
    >
      {!idle ? <Running /> : job ? <JobStage job={job} again="Record again" onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : (
        <>
          {left.map((l) => (
            <div className="needs lost" key={l.path}>
              <span>A recording from {new Date(l.at).toLocaleString()} was never saved. {formatBytes(l.size)}.</span>
              <span className="row">
                <button className="btn small" onClick={() => void saveRecording(l.path, { region: null, kind: 'window', fps: 30, quality: o.quality, card: o.card, at: l.at })}>Save it now</button>
                <button className="btn small" onClick={() => void call('record:discard', l.path).then(look)}>Delete it</button>
              </span>
            </div>
          ))}
          {source && size && what !== 'window' && (
            <PictureFit url={source.picture} alt={source.name} size={size}>
              {({ scale }) => area && <CropFrame base={size} k={scale} crop={area} ratio={null} onCrop={setCrop} />}
            </PictureFit>
          )}
          {what === 'window' && (
            <ul className="page-grid windows" aria-label="Windows">
              {choices.map((s) => <li key={s.id}><button className="tile" aria-pressed={s.id === source?.id} onClick={() => setPicked(s.id)}><img className="shot" src={s.picture} alt="" /><span className="truncate" title={s.name}>{s.name}</span></button></li>)}
              {looked[kind] && !choices.length && <li className="aside">No open windows were found. Minimised ones cannot be recorded.</li>}
            </ul>
          )}
          <div className="strip">
            {what !== 'window' && choices.length > 1 && choices.map((s) => <button key={s.id} className="btn small" aria-pressed={s.id === source?.id} onClick={() => { setPicked(s.id); setCrop(null) }}>{s.name}</button>)}
            <button className="btn small" onClick={() => void look()}><Icon path={GLYPH.retry} size={14} />Look again</button>
            <span className="dim mono">{what === 'window' ? '' : source?.size}</span>
          </div>
        </>
      )}
    </ToolFrame>
  )
}

function Running() {
  const s = useRecording()
  const [now, setNow] = useState(() => Date.now())
  const level = useRef<HTMLSpanElement>(null)
  const [heard, setHeard] = useState(false)
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now())
      const v = soundLevel()
      setHeard(v !== null)
      if (v !== null) level.current?.style.setProperty('transform', `scaleX(${Math.sqrt(v).toFixed(3)})`)
    }, 100)
    return () => clearInterval(t)
  }, [])
  const on = s.phase === 'running' || s.phase === 'paused'
  return (
    <div className="outcome recording" role="status">
      {s.phase === 'counting' ? <><span className="big display">{s.count}</span><p>Get ready. Recording {s.name}.</p></>
        : on ? (
          <>
            <span className="big mono" data-paused={s.phase === 'paused'}>{formatTime(elapsed(s, Math.max(now, s.since)) / 1000, 0)}</span>
            <h2 className="display">{s.phase === 'paused' ? 'Paused' : `Recording ${s.name}`}</h2>
            {heard && <span className="meter" aria-hidden="true"><span ref={level} /></span>}
            <p>{s.hotkey ? <>Press <kbd>{s.hotkey}</kbd> anywhere to stop.</> : 'Another program uses the stop keys, so come back here to stop.'}</p>
            <button className="btn" onClick={pauseRecording}>{s.phase === 'paused' ? 'Carry on' : 'Pause'}</button>
          </>
        ) : <p>{s.phase === 'saving' ? 'Finishing the recording' : 'Asking Windows for the picture'}</p>}
    </div>
  )
}
