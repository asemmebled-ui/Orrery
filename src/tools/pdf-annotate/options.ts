import { z } from 'zod'
/** Points from the top left of the page as it is shown. */
const num = z.number().min(-20000).max(20000)
const colour = z.string().regex(/^#[0-9a-f]{6}$/i)
const page = z.number().int().min(1)
export const markSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('highlight'), page, colour, boxes: z.array(z.object({ x: num, y: num, w: num, h: num })).min(1).max(2000) }),
  z.object({ kind: z.literal('pen'), page, colour, width: z.number().min(0.2).max(60), points: z.array(z.tuple([num, num])).min(1).max(20000) }),
  z.object({ kind: z.literal('text'), page, colour, x: num, y: num, size: z.number().min(4).max(200), text: z.string().min(1).max(5000) }),
  /** A signature or stamp: a PNG with a clear background. */
  z.object({ kind: z.literal('picture'), page, x: num, y: num, w: z.number().min(1).max(20000), h: z.number().min(1).max(20000), png: z.string().startsWith('data:image/png;base64,').max(6_000_000) })
])
export type Mark = z.infer<typeof markSchema>
export const annotateOptions = z.object({
  marks: z.array(markSchema).max(5000),
  /** Form answers by field name. A tick box holds its "on" value, or an empty text. */
  answers: z.record(z.string(), z.union([z.string().max(20000), z.array(z.string().max(2000)).max(500)])),
  /** Turns answers into plain page content that cannot be changed. */
  flatten: z.boolean()
})
export const LINE = 1.25
/** How far below the top of a line its letters stand, as a share of the size. */
export const BASE = 1

const fixed = (n: number): string => String(Math.round(n * 1000) / 1000)

/** A smooth line through the points, in page coordinates with y pointing down. */
export function strokePath(points: [number, number][]): string {
  const [first, ...rest] = points
  const p = (q: [number, number]): string => `${fixed(q[0])} ${fixed(q[1])}`
  if (!rest.length) return `M ${p(first!)} L ${fixed(first![0] + 0.01)} ${fixed(first![1])}`
  let d = `M ${p(first!)}`
  for (let i = 0; i < rest.length - 1; i++) d += ` Q ${p(rest[i]!)} ${p([(rest[i]![0] + rest[i + 1]![0]) / 2, (rest[i]![1] + rest[i + 1]![1]) / 2])}`
  return `${d} L ${p(rest.at(-1)!)}`
}
