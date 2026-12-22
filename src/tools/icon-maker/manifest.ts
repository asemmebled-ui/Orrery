import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'icon-maker',
  number: 24,
  name: 'Icon maker',
  category: 'images',
  description: 'Make an .ico file and a full favicon set.',
  keywords: ['favicon', 'ico', 'app icon', 'website icon'],
  accepts: { extensions: IMAGE },
  icon: 'M4 4h16v16H4z M4 8h16 M6.5 6h.5 M9 6h.5 M12 10.5l1.2 2.5 2.8.3-2 1.9.5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-1.9 2.8-.3z'
})
