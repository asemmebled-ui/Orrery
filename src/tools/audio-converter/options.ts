import { z } from 'zod'
export const FORMATS = ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus'] as const
export const audioOptions = z.object({
  to: z.enum(FORMATS),
  /** Thousands of bits a second, for formats that shrink the sound. */
  rate: z.union([z.literal(96), z.literal(128), z.literal(192), z.literal(256), z.literal(320)]),
  /** Only for a single file. */
  cut: z.object({ start: z.number().min(0), end: z.number().positive() }).refine((c) => c.end - c.start >= 0.05, 'The end must come after the start').nullable(),
  /** Seconds. */
  fadeIn: z.number().min(0).max(30), fadeOut: z.number().min(0).max(30),
  mono: z.boolean()
})
export type AudioOptions = z.infer<typeof audioOptions>
export const isLossless = (to: AudioOptions['to']): boolean => to === 'wav' || to === 'flac'
/** Points across the drawn waveform. */
export const POINTS = 1400
