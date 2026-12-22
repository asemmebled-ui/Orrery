import { z } from 'zod'
import { FORMATS } from '../../shared/images'
export const convertOptions = z.object({
  format: z.enum(FORMATS),
  quality: z.number().int().min(1).max(100),
  background: z.string().regex(/^#[0-9a-f]{6}$/i)
})
export type ConvertOptions = z.infer<typeof convertOptions>
