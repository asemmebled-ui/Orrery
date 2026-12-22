import { z } from 'zod'
export const cutOptions = z.object({
  background: z.string().regex(/^#[0-9a-f]{6}$/i).nullable(),
  /** Cuts the picture down to the subject. */
  crop: z.boolean(),
  format: z.enum(['png', 'webp', 'jpg'])
})
export type CutOptions = z.infer<typeof cutOptions>
export interface CutSample { of: string; width: number; height: number; box: { left: number; top: number; width: number; height: number } | null }
