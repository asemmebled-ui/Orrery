import { z } from 'zod'
export const PLACES = ['top-left', 'top', 'top-right', 'bottom-left', 'bottom', 'bottom-right'] as const
const colour = z.string().regex(/^#[0-9a-f]{6}$/i)
export const stampOptions = z.object({
  mark: z.object({
    /** Empty means no watermark. */
    text: z.string().max(200), colour, opacity: z.number().min(0.03).max(1),
    /** Share of the page the words stretch across. */
    size: z.number().min(0.05).max(1), angle: z.number().min(-90).max(90), repeat: z.boolean()
  }),
  numbers: z.object({
    on: z.boolean(), place: z.enum(PLACES), style: z.enum(['n', 'n-of', 'page-n', 'dash']), start: z.number().int().min(0).max(100000),
    /** Pages at the front without a number, such as a cover. */
    skip: z.number().int().min(0).max(1000), size: z.number().min(5).max(48), colour
  })
})
export type StampOptions = z.infer<typeof stampOptions>
export const NO_STAMP: StampOptions = {
  mark: { text: '', colour: '#8a3f1d', opacity: 0.22, size: 0.7, angle: 45, repeat: false },
  numbers: { on: false, place: 'bottom', style: 'n', start: 1, skip: 0, size: 10, colour: '#333333' }
}
export const numberText = (style: StampOptions['numbers']['style'], n: number, last: number): string =>
  style === 'n' ? String(n) : style === 'n-of' ? `${n} of ${last}` : style === 'page-n' ? `Page ${n}` : `– ${n} –`
