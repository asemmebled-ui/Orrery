import { z } from 'zod'
export const soundtrackOptions = z.object({
  make: z.enum(['extract', 'mute', 'replace']),
  /** "same" keeps the sound exactly as it is in the video. */
  format: z.enum(['same', 'mp3', 'm4a', 'wav', 'flac']),
  sound: z.string().max(2000).nullable(),
  /** Keep the video's own sound under the new one. */
  mix: z.boolean(),
  ownVolume: z.number().min(0).max(2), newVolume: z.number().min(0).max(2),
  /** Start again when the new sound is shorter than the video. */
  loop: z.boolean(),
  /** Seconds before the new sound begins. */
  delay: z.number().min(0).max(36000)
})
export type SoundtrackOptions = z.infer<typeof soundtrackOptions>
