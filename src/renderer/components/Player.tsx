import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { FileInfo } from '../../shared/ipc'
import { useQuery } from '../lib/query'

export interface PlayerHandle { seek(at: number): void; toggle(from: number, to: number): void }

/** Plays a video. Formats Chromium cannot play still show the right picture for each moment, made by ffmpeg. */
export function Player({ volume = 1, rate = 1, bare = false, toolId, file, at, onTime, onPlaying, onStill, controls = false, ref }: { /** Called when only single pictures can be shown. */ onStill?: () => void; volume?: number; rate?: number; /** Leaves the note about playback to the caller. */ bare?: boolean; controls?: boolean; toolId: string; file: FileInfo; at: number; onTime: (t: number) => void; onPlaying?: (on: boolean) => void; ref?: Ref<PlayerHandle> }) {
  const video = useRef<HTMLVideoElement>(null)
  const stopAt = useRef<number | null>(null)
  const [still, setStill] = useState(false)
  const showStill = (): void => { setStill(true); onStill?.() }
  const frame = useQuery(toolId, 'frame', still ? { path: file.path, at: Math.round(at * 100) / 100 } : null, 90)

  useEffect(() => { const v = video.current; if (v) { v.volume = Math.min(1, volume); v.muted = volume === 0; v.playbackRate = rate; v.defaultPlaybackRate = rate } }, [volume, rate, still])

  useImperativeHandle(ref, () => ({
    seek: (t) => { stopAt.current = null; if (video.current) video.current.currentTime = t; onTime(t) },
    toggle: (from, to) => {
      const v = video.current
      if (!v || still) return
      if (!v.paused) return v.pause()
      if (v.currentTime < from - 0.05 || v.currentTime >= to - 0.05) v.currentTime = from
      stopAt.current = to
      void v.play()
    }
  }))
  useEffect(() => {
    let id = 0
    const watch = (): void => {
      const v = video.current
      if (v && !v.paused) {
        if (stopAt.current !== null && v.currentTime >= stopAt.current) v.pause()
        onTime(v.currentTime)
      }
      id = requestAnimationFrame(watch)
    }
    id = requestAnimationFrame(watch)
    return () => cancelAnimationFrame(id)
  }, [onTime])

  if (still) return (
    <div className="screen">
      {frame.files[0] && <img src={frame.files[0].url} alt={`The picture at this moment of ${file.name}`} />}
      {!bare && <p className="aside">This format has no live playback here, so you see single pictures. The result is not affected.</p>}
    </div>
  )
  return (
    <div className="screen">
      <video controls={controls}
        ref={video} src={file.url} preload="auto" aria-label={file.name} onError={showStill} onPlay={() => onPlaying?.(true)} onPause={() => onPlaying?.(false)}
        // Sound without a picture means Chromium cannot read this kind of video.
        onLoadedMetadata={(e) => { if (!e.currentTarget.videoWidth) showStill() }}
      />
    </div>
  )
}
