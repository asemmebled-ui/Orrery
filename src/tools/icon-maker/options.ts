import { z } from 'zod'
export const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256] as const
const colour = z.string().regex(/^#[0-9a-f]{6}$/i)
export const iconOptions = z.object({
  make: z.enum(['web', 'ico']),
  sizes: z.array(z.union(ICO_SIZES.map((n) => z.literal(n)) as never as [z.ZodLiteral<number>, z.ZodLiteral<number>])).min(1),
  fit: z.enum(['whole', 'fill']),
  trim: z.boolean(),
  /** Empty space on each side, as a share of the icon. */
  padding: z.number().min(0).max(0.4),
  background: colour.nullable(),
  round: z.number().min(0).max(0.5),
  site: z.string().max(60),
  theme: colour
})
export type IconOptions = z.infer<typeof iconOptions>

export const HEAD = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
`
export const webManifest = (o: IconOptions): string => `${JSON.stringify({
  name: o.site.trim() || 'My site', short_name: o.site.trim() || 'My site',
  icons: [
    { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: '/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  ],
  theme_color: o.theme, background_color: o.background ?? '#ffffff', display: 'standalone'
}, null, 2)}\n`
