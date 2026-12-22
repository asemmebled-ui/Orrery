import { z } from 'zod'
export const squeezeOptions = z.object({
  by: z.enum(['quality', 'size']),
  quality: z.number().int().min(1).max(100),
  /** In thousands of bytes, which stays under a limit however the other side counts it. */
  target: z.number().int().min(2).max(100_000),
  format: z.enum(['same', 'jpg', 'webp', 'avif'])
})
export type SqueezeOptions = z.infer<typeof squeezeOptions>
