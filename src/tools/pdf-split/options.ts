import { z } from 'zod'
export const splitOptions = z.discriminatedUnion('mode', [
  /** One new PDF, or one for each range. */
  z.object({ mode: z.literal('pages'), pages: z.string().max(20000), each: z.boolean() }),
  z.object({ mode: z.literal('every'), every: z.number().int().min(1).max(10000) })
])
export type SplitOptions = z.infer<typeof splitOptions>
