import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-compress',
  number: 33,
  name: 'Compress to size',
  category: 'media',
  description: 'Fit a video under 10, 25 or 50 MB.',
  keywords: ['make smaller', 'discord', 'shrink video', 'reduce size', '10 mb', '8 mb', 'compress video'],
  accepts: { extensions: VIDEO },
  icon: 'M4 19a9 9 0 1 1 16 0 M12 15l4-5 M10.5 15a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z M5 12h1.5 M12 5v1.5 M17.5 12H19'
})
