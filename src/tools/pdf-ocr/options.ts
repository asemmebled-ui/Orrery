import { z } from 'zod'
export const ocrOptions = z.object({
  make: z.enum(['pdf', 'text', 'both']),
  /** Reads pages again even when they already hold text. */
  again: z.boolean()
})
export type OcrOptions = z.infer<typeof ocrOptions>
