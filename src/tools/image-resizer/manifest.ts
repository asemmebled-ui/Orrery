import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-resizer',
  number: 13,
  name: 'Resizer',
  category: 'images',
  description: 'Resize pictures by pixels, percent or preset, one or many.',
  keywords: ['resize image', 'scale', 'make smaller', 'dimensions', 'wallpaper', '1080p', 'change size'],
  accepts: { extensions: IMAGE },
  icon: 'M4 4h16v16H4z M4 12h8v8 M14 10l4-4 M14.5 6H18v3.5'
})
