import { z } from 'zod'
export interface Source { id: string; name: string; kind: 'screen' | 'window'; /** A small picture of it, kept in memory only. */ picture: string; width: number; height: number; /** Real pixels, known for screens. */ size: string }
export interface Leftover { path: string; name: string; size: number; at: number }
export const beginInput = z.object({ source: z.string().regex(/^(screen|window):[\d:]+$/), sound: z.boolean(), hide: z.boolean(), ext: z.enum(['mkv', 'webm']) })
export interface Begun { id: string; /** The keys that stop it from anywhere, or null when another program has them. */ hotkey: string | null }

const part = z.number().min(0).max(1)
export const recordOptions = z.object({
  /** As shares of the whole picture, so display scaling cannot shift it. */
  region: z.object({ x: part, y: part, w: part.positive(), h: part.positive() }).nullable(),
  kind: z.enum(['screen', 'window']),
  fps: z.union([z.literal(30), z.literal(60)]),
  quality: z.enum(['high', 'good', 'small']),
  card: z.boolean(),
  /** When it began, for the file's name. */
  at: z.number().int().positive()
})
export type RecordOptions = z.infer<typeof recordOptions>
