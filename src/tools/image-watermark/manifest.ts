import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-watermark',
  number: 20,
  name: 'Image watermark',
  category: 'images',
  description: 'Add text or a logo to one picture or a whole batch.',
  keywords: ['watermark photo', 'logo', 'copyright', 'stamp'],
  accepts: { extensions: IMAGE },
  icon: 'M3 5h18v14H3z M3 15l5-5 5 5 M12 14l3-3 6 5 M14 8h4'
})
