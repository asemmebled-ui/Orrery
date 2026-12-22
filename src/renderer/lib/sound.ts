import { useUi } from './store'

let audio: AudioContext | null = null

/** A soft, short mechanical tick. Does nothing unless the person turned it on. */
export function tick(): void {
  if (!useUi.getState().app.settings.clicks) return
  audio ??= new AudioContext()
  const t = audio.currentTime
  const length = Math.floor(audio.sampleRate * 0.018)
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 6
  const source = new AudioBufferSourceNode(audio, { buffer })
  const filter = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 2400, Q: 1.4 })
  const gain = new GainNode(audio, { gain: 0.12 })
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start(t)
}
