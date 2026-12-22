import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-converter',
  number: 15,
  name: 'Converter',
  category: 'images',
  description: 'Change format: PNG, JPG, WebP, AVIF, GIF, TIFF, BMP, HEIC.',
  keywords: ['convert image', 'heic to jpg', 'webp to png', 'change format', 'iphone photo'],
  accepts: { extensions: IMAGE },
  icon: 'M4 9a8 8 0 0 1 14-3l2 2 M20 4v4h-4 M20 15a8 8 0 0 1-14 3l-2-2 M4 20v-4h4 M12 9.5 14.5 12 12 14.5 9.5 12z'
})
