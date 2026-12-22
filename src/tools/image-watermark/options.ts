import { z } from 'zod'
export const SPOTS = ['northwest', 'north', 'northeast', 'west', 'centre', 'east', 'southwest', 'south', 'southeast'] as const
export const markOptions = z.object({
  kind: z.enum(['text', 'logo']),
  text: z.string().max(200),
  colour: z.string().regex(/^#[0-9a-f]{6}$/i),
  /** A dark edge, so light words show on a light picture. */
  shadow: z.boolean(),
  logo: z.string().max(2000).nullable(),
  /** Share of the picture's width. */
  size: z.number().min(0.02).max(1),
  opacity: z.number().min(0.03).max(1),
  angle: z.number().min(-90).max(90),
  spot: z.enum(SPOTS),
  /** Share of the picture's shorter side. */
  margin: z.number().min(0).max(0.3),
  repeat: z.boolean()
})
export type MarkOptions = z.infer<typeof markOptions>
