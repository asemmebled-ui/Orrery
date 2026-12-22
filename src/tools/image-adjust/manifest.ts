import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-adjust',
  number: 19,
  name: 'Adjust and filters',
  category: 'images',
  description: 'Tune brightness, contrast, colour, curves and sharpness.',
  keywords: ['brightness', 'contrast', 'saturation', 'curves', 'sharpen', 'black and white', 'edit photo'],
  accepts: { extensions: IMAGE },
  icon: 'M6 3v8 M6 15v6 M4 13a2 2 0 1 0 4 0 2 2 0 0 0-4 0z M12 3v3 M12 10v11 M10 8a2 2 0 1 0 4 0 2 2 0 0 0-4 0z M18 3v11 M18 18v3 M16 16a2 2 0 1 0 4 0 2 2 0 0 0-4 0z'
})
