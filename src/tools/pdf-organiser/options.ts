import { z } from 'zod'
export const organiseOptions = z.object({
  pages: z.array(z.object({
    /** Position in the list of files, or null for an empty page. */
    file: z.number().int().min(0).nullable(),
    page: z.number().int().min(1),
    turn: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
    /** Size of an empty page, in points. */
    width: z.number().min(10).max(14400).optional(),
    height: z.number().min(10).max(14400).optional()
  })).min(1, 'Keep at least one page').max(20000)
})
export type OrganiseOptions = z.infer<typeof organiseOptions>
