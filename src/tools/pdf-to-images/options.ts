import { z } from 'zod'
export const toImagesOptions = z.object({
  format: z.enum(['png', 'jpg']),
  dpi: z.number().int().min(36).max(1200),
  quality: z.number().int().min(1).max(100),
  /** Empty means every page. */
  pages: z.string().max(20000)
})
export type ToImagesOptions = z.infer<typeof toImagesOptions>
