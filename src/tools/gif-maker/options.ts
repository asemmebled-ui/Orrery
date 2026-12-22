import { z } from 'zod'
import { area } from '../../shared/crop'
const base = z.object({
  start: z.number().min(0), end: z.number().positive(),
  width: z.number().int().min(16).max(1920), fps: z.number().min(2).max(50),
  crop: area.nullable(),
  /** How missing colours are mixed. */
  mix: z.enum(['pattern', 'smooth', 'none']),
  loop: z.boolean()
})
const ordered = (o: { start: number; end: number }): boolean => o.end - o.start >= 0.04
/** What a preset keeps: how it looks, not which part of which video. */
export const gifLook = base.pick({ width: true, fps: true, mix: true, loop: true })
export const gifOptions = base.refine(ordered, 'The end must come after the start')
export const sampleInput = base.extend({ path: z.string() }).refine(ordered)
export type GifOptions = z.infer<typeof gifOptions>
/** GIF frame times are whole hundredths of a second, so only these rates play at the right speed. */
export const RATES = [10, 12.5, 20, 25, 100 / 3, 50]
export const LONGEST = 60
export const SAMPLE = 3
export const gifHeight = (from: { width: number; height: number }, width: number): number => Math.max(1, Math.round((from.height * width) / from.width))
