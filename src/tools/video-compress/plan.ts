import { z } from 'zod'
import type { VideoInfo } from '../../shared/video'

export const compressOptions = z.object({
  /** In millions of bytes, the smaller of the two meanings of MB, so it fits under either limit. */
  target: z.number().min(0.5).max(20000),
  /** Shorter side in pixels. Null chooses for you. */
  res: z.number().int().positive().nullable()
})
export type CompressOptions = z.infer<typeof compressOptions>

export interface Plan { width: number; height: number; fps: number; videoK: number; audioK: number; quality: 'Very good' | 'Good' | 'Soft' | 'Rough' }

const SIZES = [2160, 1440, 1080, 720, 540, 480, 360, 240, 180]
/** Bits per pixel below which H.264 starts to look blocky. */
const GOOD = 0.05

/** Divides the space between picture and sound, and picks a size the picture can fill well. Null when it cannot fit. */
export function plan(info: VideoInfo, o: CompressOptions): Plan | null {
  const overhead = info.duration * (info.fps * 14 + (info.audioCodec ? 380 : 0)) + 4000
  const total = ((o.target * 1e6 * 0.985 - overhead) * 8) / info.duration / 1000
  const audioK = !info.audioCodec ? 0 : ([128, 96, 64, 48].find((k) => k <= total * 0.15) ?? 32)
  // More than the original holds would only waste space.
  const videoK = Math.floor(Math.min(total - audioK, (info.size * 8) / info.duration / 1000))
  if (videoK < 40) return null
  const short = Math.min(info.width, info.height)
  const shape = (res: number): { width: number; height: number } => ({ width: Math.max(2, Math.round((info.width * res) / short / 2) * 2), height: Math.max(2, Math.round((info.height * res) / short / 2) * 2) })
  const richness = (res: number, fps: number): number => (videoK * 1000) / (shape(res).width * shape(res).height * fps)
  const rates = [Math.min(60, info.fps), ...(info.fps > 31 ? [30] : [])]
  const sizes = o.res ? [Math.min(o.res, short)] : [short, ...SIZES.filter((s) => s < short)]
  const options = sizes.flatMap((res) => rates.map((fps) => ({ res, fps })))
  const { res, fps } = options.find((c) => richness(c.res, c.fps) >= GOOD) ?? options.at(-1)!
  const rich = richness(res, fps)
  return { ...shape(res), fps, videoK, audioK, quality: rich >= 0.1 ? 'Very good' : rich >= GOOD ? 'Good' : rich >= 0.025 ? 'Soft' : 'Rough' }
}
