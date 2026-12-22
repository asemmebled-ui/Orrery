import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-upscaler',
  number: 18,
  name: 'Upscaler',
  category: 'images',
  description: 'Enlarge 2x or 4x with a model that runs on this PC.',
  keywords: ['make bigger', 'enlarge', 'enhance', 'higher resolution', 'ai upscale'],
  accepts: { extensions: IMAGE },
  lane: 'ai',
  icon: 'M4 13h7v7H4z M8 9V4h12v12h-5 M12 12l4.5-4.5 M13 7.5h3.5V11'
})
