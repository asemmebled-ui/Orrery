import { z } from 'zod'

export const FORMATS = ['png', 'jpg', 'webp', 'avif', 'gif', 'tiff', 'bmp'] as const
export type ImageFormat = (typeof FORMATS)[number]
export const FORMAT_NAMES: Record<ImageFormat, string> = { png: 'PNG', jpg: 'JPG', webp: 'WebP', avif: 'AVIF', gif: 'GIF', tiff: 'TIFF', bmp: 'BMP' }
export const LOSSY: readonly ImageFormat[] = ['jpg', 'webp', 'avif']
export const SEE_THROUGH: readonly ImageFormat[] = ['png', 'webp', 'avif', 'gif', 'tiff']

/** The format a picture keeps when a tool does not change it. HEIC cannot be written, so it becomes JPG. */
export function ownFormat(ext: string): ImageFormat {
  const e = ext.toLowerCase().replace('.', '')
  if (e === 'jpeg' || e === 'heic' || e === 'heif') return 'jpg'
  if (e === 'tif') return 'tiff'
  return (FORMATS as readonly string[]).includes(e) ? (e as ImageFormat) : 'png'
}

/** Windows and browsers can show these without help. */
export const SHOWS_DIRECTLY = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp']
export const previewData = z.object({ width: z.number(), height: z.number() })
