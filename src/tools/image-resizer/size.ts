import { z } from 'zod'

const side = z.number().int().min(1, 'must be at least 1 pixel').max(16383, 'must be 16383 pixels or less')

export const resizeOptions = z
  .object({
    /** fit: stay inside the box and keep the shape. exact: hit both sides. percent: scale. */
    mode: z.enum(['fit', 'exact', 'percent']),
    width: side.nullable(),
    height: side.nullable(),
    percent: z.number().min(1).max(1000),
    /** How "exact" deals with a different shape. */
    fill: z.enum(['crop', 'stretch']),
    allowEnlarge: z.boolean()
  })
  .refine((o) => o.mode !== 'fit' || o.width !== null || o.height !== null, { message: 'Enter a width or a height.', path: ['width'] })
  .refine((o) => o.mode !== 'exact' || (o.width !== null && o.height !== null), { message: 'Enter both a width and a height.', path: ['width'] })

export type ResizeOptions = z.infer<typeof resizeOptions>

export interface Size { width: number; height: number }

const clamp = (n: number): number => Math.min(16383, Math.max(1, Math.round(n)))

export function targetSize(from: Size, o: ResizeOptions): Size {
  if (o.mode === 'percent') {
    const k = o.percent / 100
    return { width: clamp(from.width * k), height: clamp(from.height * k) }
  }
  if (o.mode === 'exact') return { width: o.width ?? from.width, height: o.height ?? from.height }
  let k = Math.min(o.width ? o.width / from.width : Infinity, o.height ? o.height / from.height : Infinity)
  if (!Number.isFinite(k)) k = 1
  if (!o.allowEnlarge) k = Math.min(1, k)
  return { width: clamp(from.width * k), height: clamp(from.height * k) }
}
