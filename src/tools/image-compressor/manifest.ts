import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-compressor',
  number: 16,
  name: 'Compressor',
  category: 'images',
  description: 'Shrink a picture by quality or to a target size.',
  keywords: ['make smaller', 'compress image', 'reduce file size', 'shrink', 'optimise photo'],
  accepts: { extensions: IMAGE },
  icon: 'M4 4h16v16H4z M7 7l3.5 3.5 M7.5 10.5h3v-3 M17 17l-3.5-3.5 M16.5 13.5h-3v3'
})
