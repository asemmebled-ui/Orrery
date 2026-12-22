import { z } from 'zod'

const finite = z.number().refine(Number.isFinite)
/**
 * What to do to one picture. Steps happen in this order: mirror, quarter turns, straighten, crop.
 * The crop is in pixels, measured from the centre of the turned picture.
 */
export const editSchema = z.object({
  mirror: z.boolean(),
  flip: z.boolean(),
  quarter: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  angle: finite.min(-45).max(45),
  crop: z.object({ cx: finite, cy: finite, w: finite.positive(), h: finite.positive() }).nullable()
})
export type Edit = z.infer<typeof editSchema>
export const cropOptions = z.object({ edits: z.array(editSchema).min(1), circle: z.boolean(), /** Shape for pictures without a crop of their own. */ ratio: finite.positive().nullable() })

export const NO_EDIT: Edit = { mirror: false, flip: false, quarter: 0, angle: 0, crop: null }
