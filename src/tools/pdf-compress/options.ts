import { z } from 'zod'
export const LEVELS = {
  exact: { name: 'Exact', about: 'Packs the file better. Pictures are not touched.', dpi: null, quality: 100 },
  balanced: { name: 'Balanced', about: 'Pictures at 150 DPI. Sharp on screen and in everyday print.', dpi: 150, quality: 76 },
  small: { name: 'Small', about: 'Pictures at 96 DPI. Fine on screen, soft in print.', dpi: 96, quality: 58 }
} as const
export const compressPdfOptions = z.object({ level: z.enum(['exact', 'balanced', 'small']) })
export type Level = z.infer<typeof compressPdfOptions>['level']
