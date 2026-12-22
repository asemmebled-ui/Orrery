import { z } from 'zod'
export const trimOptions = z.object({ start: z.number().min(0), end: z.number().positive(), mode: z.enum(['fast', 'exact']) })
  .refine((o) => o.end - o.start >= 0.04, 'The end must come after the start')
export type TrimOptions = z.infer<typeof trimOptions>
