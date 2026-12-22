import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from 'react'
import { turned } from '../../shared/crop'
import type { FileInfo, JobError } from '../../shared/ipc'
import type { ToolManifest } from '../../shared/manifest'
import type { Media } from '../../shared/media'
import { formatTime } from '../../shared/time'
import { isTyping } from '../lib/keys'
import { useQuery } from '../lib/query'
import { useUi } from '../lib/store'
import { Check, Segmented } from './controls'
import { Icon } from './Icon'
import { useRoom } from './PdfPages'
import type { Fitted } from './Picture'
import { Player, type PlayerHandle } from './Player'
import { useTool } from './ToolFrame'

/** The file on show, what is inside it, and the moment being looked at. */
export function useMedia(tool: ToolManifest, need: 'video' | 'sound' | 'any', only: (f: FileInfo) => boolean = () => true) {
  const { files, job, busy, start } = useTool(tool)
  const picked = useUi((s) => s.picked[tool.id])
  const mine = files.filter(only)
  const current = mine.find((f) => f.path === picked) ?? mine[0]
  const [moment, setMoment] = useState<{ path: string; at: number }>({ path: '', at: 0 })
  const [playing, setPlaying] = useState(false)
  const [mute, setMute] = useState<string | null>(null)
  const path = current?.path ?? ''
  const got = useQuery<Media>(tool.id, 'media', current ? { path: current.path, need } : null)
  const media = !got.loading && !got.error ? got.data : undefined
  const onTime = useCallback((at: number) => setMoment({ path, at }), [path])
  return {
    files, mine, job, busy, start, current, media, error: got.error, playing, setPlaying, onTime,
    at: moment.path === path ? moment.at : 0,
    /** This file cannot be played here, only looked at. */
    silent: mute === path && path !== '', setSilent: () => setMute(path),
    pick: (f: FileInfo) => useUi.getState().pick(tool.id, f.path), reset: () => useUi.getState().setToolJob(tool.id, null)
  }
}
export type MediaState = ReturnType<typeof useMedia>

export const Problem = ({ error }: { error: JobError }) => <div className="outcome"><h2 className="display">{error.message}</h2><p>{error.hint}</p></div>

interface FitProps { toolId: string; m: MediaState; player: RefObject<PlayerHandle | null>; turn?: number; mirror?: boolean; flip?: boolean; rate?: number; volume?: number; children?: (f: Fitted) => ReactNode }
/** A video as large as the space allows, turned as asked, with room to draw over it in its own pixels. */
export function VideoFit({ toolId, m, player, turn = 0, mirror = false, flip = false, rate, volume, children }: FitProps) {
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const v = m.media?.video
  const base = v ? turned(v, turn) : null
  const scale = base && space.width ? Math.min(space.width / base.width, space.height / base.height) : 0
  return (
    <div className="page-fit" ref={room}>
      {v && base && m.current && (
        <div className="picture-box" style={{ width: base.width * scale, height: base.height * scale }}>
          <div className="spun" style={{ width: v.width * scale, height: v.height * scale, transform: `translate(-50%, -50%) rotate(${turn * 90}deg) scale(${mirror ? -1 : 1}, ${flip ? -1 : 1})` }}>
            <Player key={m.current.path} ref={player} bare toolId={toolId} file={m.current} at={m.at} rate={rate} volume={volume} onTime={m.onTime} onPlaying={m.setPlaying} onStill={m.setSilent} />
          </div>
          {scale > 0 && children?.({ ...base, scale })}
        </div>
      )}
    </div>
  )
}

/** Plays a sound file, with the same controls as a video. */
export function SoundPlayer({ m, ref }: { m: MediaState; ref: Ref<PlayerHandle> }) {
  const audio = useRef<HTMLAudioElement>(null)
  const stopAt = useRef<number | null>(null)
  const { onTime } = m
  useImperativeHandle(ref, () => ({
    seek: (t) => { stopAt.current = null; if (audio.current) audio.current.currentTime = t; onTime(t) },
    toggle: (from, to) => {
      const a = audio.current
      if (!a) return
      if (!a.paused) return a.pause()
      if (a.currentTime < from - 0.05 || a.currentTime >= to - 0.05) a.currentTime = from
      stopAt.current = to
      void a.play().catch(() => m.setSilent())
    }
  }))
  useEffect(() => {
    let id = 0
    const watch = (): void => {
      const a = audio.current
      if (a && !a.paused) {
        if (stopAt.current !== null && a.currentTime >= stopAt.current) a.pause()
        onTime(a.currentTime)
      }
      id = requestAnimationFrame(watch)
    }
    id = requestAnimationFrame(watch)
    return () => cancelAnimationFrame(id)
  }, [onTime])
  return m.current ? <audio key={m.current.path} ref={audio} src={m.current.url} preload="auto" onError={m.setSilent} onPlay={() => m.setPlaying(true)} onPause={() => m.setPlaying(false)} /> : null
}

/** Play, the time, and either a line to move along or whatever the tool puts there. Space plays and pauses. */
export function Transport({ m, player, from = 0, to, seek = true, children }: { m: MediaState; player: RefObject<PlayerHandle | null>; from?: number; to?: number; seek?: boolean; children?: ReactNode }) {
  const length = m.media?.duration ?? 0
  const end = to ?? length
  const toggle = (): void => player.current?.toggle(from, end)
  const act = useRef(toggle)
  useEffect(() => { act.current = toggle })
  const { silent } = m
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if (e.key !== ' ' || silent || isTyping(e.target) || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]')) return
      if (e.target instanceof HTMLElement && e.target.closest('button, input, select, summary, [role="button"]')) return
      e.preventDefault()
      act.current()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [silent])
  return (
    <div className="transport">
      <button className="btn" title="Space" disabled={!m.media || silent} onClick={toggle}><Icon path={m.playing ? 'M8 5v14 M16 5v14' : 'M7 4l13 8-13 8z'} size={16} />{m.playing ? 'Pause' : 'Play'}</button>
      <span className="mono">{formatTime(m.at, 2)}</span>
      {seek && <input type="range" className="slider seek" aria-label="Position" min={0} max={length || 1} step={0.01} value={Math.min(m.at, length)} style={{ '--at': length ? Math.min(1, m.at / length) : 0 } as CSSProperties} onChange={(e) => player.current?.seek(Number(e.target.value))} />}
      {seek && <span className="mono dim">{formatTime(length, 0)}</span>}
      {children}
    </div>
  )
}
export const NoPlayback = ({ sound = false }: { sound?: boolean }) => <p className="aside">{sound ? 'This format cannot be played here. The result is not affected.' : 'This format has no live playback here, so you see single pictures. The result is not affected.'}</p>

/** The loudest moments of a sound from start to end. A second shape shows it after a change of volume. */
export function Waveform({ peaks, gain, limit }: { peaks: number[] | undefined; /** Times louder. */ gain?: number; limit?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const space = useRoom(box)
  const theme = useUi((s) => s.app.settings.theme)
  useEffect(() => {
    const c = canvas.current
    const g = c?.getContext('2d')
    if (!c || !g || !space.width) return
    const [w, h] = [Math.round(space.width * devicePixelRatio), Math.round(space.height * devicePixelRatio)]
    c.width = w
    c.height = h
    const style = getComputedStyle(c)
    const colour = (name: string): string => style.getPropertyValue(name).trim()
    g.fillStyle = colour('--line')
    g.fillRect(0, h / 2, w, 1)
    if (!peaks?.length) return
    const step = Math.max(2, Math.round(2 * devicePixelRatio))
    const bars = Math.floor(w / step)
    const draw = (fill: string, alter: (v: number) => number): void => {
      g.fillStyle = fill
      for (let i = 0; i < bars; i++) {
        const [a, b] = [Math.floor((i / bars) * peaks.length), Math.max(Math.floor((i / bars) * peaks.length) + 1, Math.floor(((i + 1) / bars) * peaks.length))]
        let v = 0
        for (let n = a; n < b; n++) v = Math.max(v, peaks[n] ?? 0)
        const tall = Math.max(1, alter(v) * h * 0.94)
        g.fillRect(i * step, (h - tall) / 2, Math.max(1, step - 1), tall)
      }
    }
    if (gain === undefined) return draw(colour('--accent'), (v) => v)
    const after = (v: number): number => Math.min(limit ?? 1, v * gain)
    // The larger one goes behind, so both can be seen.
    if (gain >= 1) { draw(colour('--signal'), after); draw(colour('--dim'), (v) => v) } else { draw(colour('--dim'), (v) => v); draw(colour('--signal'), after) }
  }, [peaks, gain, limit, space.width, space.height, theme])
  return <div className="waveform" ref={box}><canvas ref={canvas} aria-hidden="true" /></div>
}

type Quality = 'high' | 'good' | 'small'
/** How good the picture is, and what does the work. */
export function EncodeSettings({ toolId, quality, card, onQuality, onCard }: { toolId: string; quality: Quality; card: boolean; onQuality: (q: Quality) => void; onCard: (on: boolean) => void }) {
  const found = useQuery<string | null>(toolId, 'card', {})
  return (
    <>
      <div className="field">
        <span className="label">Quality</span>
        <Segmented label="Quality" value={quality} onChange={onQuality} options={[['high', 'High'], ['good', 'Good'], ['small', 'Small file']]} />
      </div>
      {!found.loading && found.data && <Check checked={card} onChange={onCard} note={`Your ${found.data} card does the work. Much faster, with slightly larger files.`}>Use the graphics card</Check>}
    </>
  )
}
