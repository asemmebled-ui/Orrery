import { z } from 'zod'
export const upOptions = z.object({ times: z.union([z.literal(2), z.literal(4)]), subject: z.enum(['photo', 'drawing']), format: z.enum(['png', 'jpg', 'webp']) })
export type UpOptions = z.infer<typeof upOptions>
/** The largest result, in pixels. */
export const LIMIT = 200_000_000
/** Size of the area the preview enlarges. */
export const PEEK = { width: 360, height: 240 }
