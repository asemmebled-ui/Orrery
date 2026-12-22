import { z } from 'zod'
/** In points, upright. */
export const PAPER = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55], a5: [419.53, 595.28], legal: [612, 1008] } as const
export const bindOptions = z.object({
  /** "fit" makes each page the shape of its picture. */
  paper: z.enum(['fit', 'a4', 'letter', 'a3', 'a5', 'legal']),
  way: z.enum(['auto', 'upright', 'wide']),
  /** In millimetres. */
  margin: z.number().min(0).max(80),
  name: z.string().max(150)
})
export type BindOptions = z.infer<typeof bindOptions>

/** Page size and where the picture goes on it, in points. */
export function place(image: { width: number; height: number }, o: BindOptions): { page: [number, number]; x: number; y: number; width: number; height: number } {
  const edge = (o.margin / 25.4) * 72
  if (o.paper === 'fit') {
    // 96 pixels to the inch, held inside the largest page PDF readers accept.
    const k = Math.min(0.75, (14400 - 2 * edge) / Math.max(image.width, image.height))
    const [width, height] = [image.width * k, image.height * k]
    return { page: [width + 2 * edge, height + 2 * edge], x: edge, y: edge, width, height }
  }
  const [a, b] = PAPER[o.paper]
  const wide = o.way === 'wide' || (o.way === 'auto' && image.width > image.height)
  const page: [number, number] = wide ? [b, a] : [a, b]
  const k = Math.min((page[0] - 2 * edge) / image.width, (page[1] - 2 * edge) / image.height)
  const [width, height] = [image.width * k, image.height * k]
  return { page, x: (page[0] - width) / 2, y: (page[1] - height) / 2, width, height }
}
