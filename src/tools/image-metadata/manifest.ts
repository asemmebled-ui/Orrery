import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-metadata',
  number: 21,
  name: 'Metadata',
  category: 'images',
  description: 'See what a photo reveals, including where it was taken, and strip it.',
  keywords: ['exif', 'gps', 'location', 'privacy', 'strip metadata', 'camera info'],
  accepts: { extensions: IMAGE },
  icon: 'M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11z M12 7.5v.5 M12 10v4'
})
