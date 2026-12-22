import { z } from 'zod'
export const levelOptions = z.object({
  /** LUFS, the unit broadcasters and streaming services use. */
  target: z.number().min(-40).max(-6),
  /** The highest peak allowed, in decibels below the maximum. */
  peak: z.number().min(-9).max(-0.1)
})
export type LevelOptions = z.infer<typeof levelOptions>
export interface Loudness { loudness: number; peak: number; range: number; threshold: number; duration: number }
/** Below this there is nothing but silence. */
export const SILENT = -69
/** What it takes to reach the target: only turning it up or down, or also holding back the loudest moments. */
export function plan(l: Loudness, o: LevelOptions): { gain: number; squeeze: boolean } {
  const gain = o.target - l.loudness
  return { gain, squeeze: l.peak + gain > o.peak + 0.05 }
}
