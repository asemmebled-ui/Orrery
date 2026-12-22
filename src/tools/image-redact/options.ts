import { z } from 'zod'
const side = z.number().min(-100000).max(100000)
export const coverSchema = z.object({ x: side, y: side, w: z.number().min(1).max(100000), h: z.number().min(1).max(100000), style: z.enum(['solid', 'blur', 'pixels']), colour: z.string().regex(/^#[0-9a-f]{6}$/i) })
export type Cover = z.infer<typeof coverSchema>
/** One list of covered areas for each file, in the picture's own pixels. */
export const redactOptions = z.object({ covers: z.array(z.array(coverSchema).max(500)) })
