import { z } from 'zod'
import { ENCODINGS, type EncodingName } from '../../shared/subs'
export const subtitleOptions = z.object({
  how: z.enum(['track', 'burn']),
  /** Three letters, as video files want them. */
  language: z.string().regex(/^[a-z]{3}$/),
  encoding: z.enum(ENCODINGS.map(([id]) => id) as [EncodingName, ...EncodingName[]]),
  /** Seconds. Positive shows the words later. */
  shift: z.number().min(-3600).max(3600),
  look: z.object({ size: z.number().min(0.02).max(0.15), colour: z.string().regex(/^#[0-9a-f]{6}$/i), edge: z.enum(['outline', 'box', 'none']), place: z.enum(['bottom', 'top']), bold: z.boolean() }),
  quality: z.enum(['high', 'good', 'small']),
  card: z.boolean()
})
export type SubtitleOptions = z.infer<typeof subtitleOptions>
export const LANGUAGES = [['eng', 'English'], ['jpn', 'Japanese'], ['spa', 'Spanish'], ['fra', 'French'], ['deu', 'German'], ['ita', 'Italian'], ['por', 'Portuguese'], ['nld', 'Dutch'], ['pol', 'Polish'], ['rus', 'Russian'], ['ukr', 'Ukrainian'], ['zho', 'Chinese'], ['kor', 'Korean'], ['ara', 'Arabic'], ['hin', 'Hindi'], ['tur', 'Turkish'], ['swe', 'Swedish'], ['und', 'Not stated']] as const
export const isSubFile = (name: string): boolean => /\.(srt|vtt|ass)$/i.test(name)
