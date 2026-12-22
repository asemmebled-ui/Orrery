import { create } from 'zustand'
import type { RecordOptions, Source } from '../../shared/record'
import { call, useUi } from './store'

export interface Wish { source: Source; region: RecordOptions['region']; sound: boolean; /** A microphone's id, or null for none. */ mic: string | null; fps: 30 | 60; quality: RecordOptions['quality']; card: boolean; wait: number; hide: boolean }
type Phase = 'idle' | 'starting' | 'counting' | 'running' | 'paused' | 'saving'
interface State { phase: Phase; /** Seconds left before it begins. */ count: number; /** When this stretch began, and what came before it. */ since: number; banked: number; hotkey: string | null; name: string }
const IDLE: State = { phase: 'idle', count: 0, since: 0, banked: 0, hotkey: null, name: '' }

/** Lives outside any screen, so leaving the recorder does not stop a recording. */
export const useRecording = create<State>(() => IDLE)
export const elapsed = (s: State, now: number): number => s.banked + (s.phase === 'running' ? now - s.since : 0)

/** The first one Chromium can make here. H.264 can go into an MP4 without encoding it again. */
const KINDS = [['video/x-matroska;codecs=avc1,opus', 'mkv'], ['video/webm;codecs=h264,opus', 'webm'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm', 'webm']] as const
const BITS = { high: 0.2, good: 0.12, small: 0.07 }

let recorder: MediaRecorder | null = null
let release: () => void = () => {}
let meter: AnalyserNode | null = null
let giveUp: (() => void) | null = null

/** How loud it is right now, from 0 to 1. Null when no sound is recorded. */
export function soundLevel(): number | null {
  if (!meter) return null
  const data = new Uint8Array(meter.fftSize)
  meter.getByteTimeDomainData(data)
  return Math.min(1, data.reduce((n, v) => Math.max(n, Math.abs(v - 128)), 0) / 128)
}

const say = (e: unknown): string => {
  const name = e instanceof DOMException ? e.name : ''
  return name === 'NotAllowedError' ? 'Windows did not allow this. Check Settings, Privacy and security, Microphone.' : name === 'NotFoundError' ? 'That microphone is no longer there. Choose another one.' : e instanceof Error ? e.message : String(e)
}

export async function startRecording(w: Wish): Promise<void> {
  if (useRecording.getState().phase !== 'idle') return
  const [mime, ext] = KINDS.find(([m]) => MediaRecorder.isTypeSupported(m)) ?? KINDS[3]
  useRecording.setState({ ...IDLE, phase: 'starting', name: w.source.name })
  const begun = await call('record:begin', { source: w.source.id, sound: w.sound, hide: w.hide, ext })
  if (!begun) return useRecording.setState(IDLE)
  const streams: MediaStream[] = []
  let audio: AudioContext | null = null
  release = () => {
    for (const s of streams) for (const t of s.getTracks()) t.stop()
    void audio?.close()
    recorder = null
    meter = null
    giveUp = null
    release = () => {}
  }
  try {
    const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    const picture = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: w.fps, max: w.fps } }, audio: w.sound ? raw : false })
    streams.push(picture)
    const tracks: MediaStreamTrack[] = [...picture.getVideoTracks()]
    if (w.mic !== null) streams.push(await navigator.mediaDevices.getUserMedia({ audio: { ...(w.mic ? { deviceId: { exact: w.mic } } : {}), echoCancellation: false, noiseSuppression: true } }))
    const heard = streams.filter((s) => s.getAudioTracks().length)
    if (w.sound && !picture.getAudioTracks().length) useUi.getState().notify('This PC did not hand over its sound, so only the picture is recorded.', 'error')
    if (heard.length) {
      // Both sounds are mixed into one track, which also stays in step when one of them is silent.
      audio = new AudioContext({ sampleRate: 48000 })
      const out = audio.createMediaStreamDestination()
      const limiter = audio.createDynamicsCompressor()
      limiter.threshold.value = -3
      limiter.ratio.value = 20
      for (const s of heard) audio.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(limiter)
      meter = audio.createAnalyser()
      meter.fftSize = 1024
      limiter.connect(meter)
      limiter.connect(out)
      tracks.push(...out.stream.getAudioTracks())
    }
    const video = picture.getVideoTracks()[0]!
    const { width = 1920, height = 1080 } = video.getSettings()

    if (w.wait) {
      let stopped = false
      giveUp = () => { stopped = true }
      for (let n = w.wait; n > 0 && !stopped; n--) {
        useRecording.setState({ phase: 'counting', count: n })
        await new Promise((r) => setTimeout(r, 1000))
      }
      giveUp = null
      if (stopped) { await call('record:discard', begun.id); return }
    }
    if (w.hide) { await call('record:hide'); await new Promise((r) => setTimeout(r, 350)) }

    const made = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: Math.round(Math.min(60e6, Math.max(4e6, width * height * w.fps * BITS[w.quality]))), audioBitsPerSecond: 192_000 })
    recorder = made
    let queue: Promise<void> = Promise.resolve()
    let trouble: string | null = null
    made.ondataavailable = (e) => {
      if (!e.data.size) return
      queue = queue.then(async () => {
        if (trouble) return
        try { await window.orrery.call('record:chunk', { id: begun.id, bytes: new Uint8Array(await e.data.arrayBuffer()) }) } catch (x) { trouble = say(x); if (made.state !== 'inactive') made.stop() }
      })
    }
    made.onerror = (e) => { trouble ??= `The recording stopped early. ${say((e as Event & { error?: unknown }).error ?? 'The picture could not be encoded.')}` }
    // The recorded window was closed.
    video.onended = () => { if (made.state !== 'inactive') made.stop() }
    const finished = new Promise<void>((r) => { made.onstop = () => r() })
    const at = Date.now()
    made.start(1000)
    useRecording.setState({ phase: 'running', since: at, banked: 0, hotkey: begun.hotkey })
    await finished
    useRecording.setState({ phase: 'saving' })
    await queue
    release()
    const file = await call('record:end', begun.id)
    if (trouble) useUi.getState().notify(trouble, 'error')
    if (file) await saveRecording(file.path, { region: w.region, kind: w.source.kind, fps: w.fps, quality: w.quality, card: w.card, at })
  } catch (e) {
    useUi.getState().notify(say(e), 'error')
    await call('record:discard', begun.id)
  } finally {
    release()
    useRecording.setState(IDLE)
  }
}

/** Turns a raw recording into a video. */
export async function saveRecording(path: string, options: RecordOptions): Promise<void> {
  const id = await call('jobs:start', { toolId: 'screen-recorder', files: [path], options })
  if (id) useUi.getState().setToolJob('screen-recorder', id)
}

export function stopRecording(): void {
  if (giveUp) return giveUp()
  if (recorder && recorder.state !== 'inactive') recorder.stop()
}
export function pauseRecording(): void {
  const s = useRecording.getState()
  if (recorder?.state === 'recording') { recorder.pause(); useRecording.setState({ phase: 'paused', banked: elapsed(s, Date.now()) }) }
  else if (recorder?.state === 'paused') { recorder.resume(); useRecording.setState({ phase: 'running', since: Date.now() }) }
}
