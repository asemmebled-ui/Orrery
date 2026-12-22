import { z } from 'zod'

export const videoInfo = z.object({
  duration: z.number(),
  /** As shown, with any rotation applied. */
  width: z.number(),
  height: z.number(),
  fps: z.number(),
  videoCodec: z.string(),
  audioCodec: z.string().nullable(),
  size: z.number(),
  /** Recorded with high dynamic range, as iPhones do by default. */
  hdr: z.boolean()
})
export type VideoInfo = z.infer<typeof videoInfo>
