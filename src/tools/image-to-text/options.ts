import { z } from 'zod'
export const textOptions = z.object({
  join: z.boolean(),
  /** Text already read and corrected on screen, in file order. */
  texts: z.array(z.string().max(1_000_000).nullable()).default([])
})
