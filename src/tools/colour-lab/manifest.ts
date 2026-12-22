import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'colour-lab',
  number: 58,
  name: 'Colour lab',
  category: 'everyday',
  description: 'Pick a colour off the screen, build palettes, check contrast.',
  keywords: ['color picker', 'eyedropper', 'hex', 'rgb', 'hsl', 'oklch', 'palette', 'contrast checker'],
  accepts: { extensions: IMAGE },
  icon: 'M12 3c4 5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2-6 6-11z M12 3v17 M12 9l4 1.5 M12 13h6 M12 17l4.5 1'
})
