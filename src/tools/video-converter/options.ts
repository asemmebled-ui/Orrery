import { z } from 'zod'
import { codecName, isPictureSub, keepsPicture, keepsSound, type Codec, type Media } from '../../shared/media'

export const convertOptions = z.object({
  to: z.enum(['mp4', 'mkv', 'webm', 'mov']),
  /** Encode even when the streams could be copied as they are. */
  again: z.boolean(),
  codec: z.enum(['h264', 'hevc']),
  quality: z.enum(['high', 'good', 'small']),
  /** Use the graphics card when it can. */
  card: z.boolean()
})
export type ConvertOptions = z.infer<typeof convertOptions>
export const codecFor = (o: ConvertOptions): Codec => (o.to === 'webm' ? 'vp9' : o.codec)

/** What will happen to each part, worked out the same way for the screen and the job. */
export function plan(m: Media, o: ConvertOptions) {
  const picture = o.again || !keepsPicture(m, o.to) ? codecFor(o) : null
  const sounds = m.sounds.map((s) => ({ ...s, make: keepsSound(s.codec, o.to) ? null : o.to === 'webm' ? 'opus' as const : 'aac' as const }))
  const subtitles = m.subtitles.filter((s) => o.to === 'mkv' || !isPictureSub(s.codec))
  return { picture, sounds, subtitles, dropped: m.subtitles.length - subtitles.length }
}
export const describe = (from: string, to: string | null): string => (to ? `${codecName(from)} to ${codecName(to)}` : `${codecName(from)}, copied as it is`)
