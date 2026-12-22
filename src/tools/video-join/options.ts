import { z } from 'zod'
import type { Media } from '../../shared/media'
export const joinOptions = z.object({
  /** Which clip sets the size: the largest, or the first. */
  frame: z.enum(['largest', 'first']),
  /** What fills the space around a clip of another shape. */
  fill: z.enum(['bars', 'crop']),
  /** Join without encoding when the clips match. */
  fast: z.boolean(),
  quality: z.enum(['high', 'good', 'small']),
  card: z.boolean()
})
export type JoinOptions = z.infer<typeof joinOptions>
export const MOST = 60

/** True when the clips can be put end to end as they are, as clips from one camera usually can. */
export function matches(all: Media[]): boolean {
  const key = (m: Media): string => JSON.stringify([m.video && [m.video.codec, m.video.width, m.video.height, m.video.pixels, Math.round(m.video.fps * 100), m.video.square, m.video.hdr], m.sounds.slice(0, 1).map((s) => [s.codec, s.channels, s.rate])])
  return all.length > 1 && all.every((m) => key(m) === key(all[0]!)) && ['h264', 'hevc'].includes(all[0]!.video?.codec ?? '')
}
export function joinedSize(all: Media[], o: Pick<JoinOptions, 'frame'>): { width: number; height: number; fps: number } {
  const v = all.flatMap((m) => (m.video ? [m.video] : []))
  const lead = o.frame === 'first' ? v[0]! : v.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a))
  return { width: Math.max(2, Math.round(lead.width / 2) * 2), height: Math.max(2, Math.round(lead.height / 2) * 2), fps: Math.min(60, Math.max(...v.map((x) => x.fps))) }
}
