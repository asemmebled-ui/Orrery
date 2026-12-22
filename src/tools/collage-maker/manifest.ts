import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'collage-maker',
  number: 23,
  name: 'Collage maker',
  category: 'images',
  description: 'Set several pictures into one layout.',
  keywords: ['combine photos', 'grid', 'montage', 'side by side'],
  accepts: { extensions: IMAGE },
  icon: 'M3 4h10v9H3z M15 4h6v5h-6z M15 11h6v9h-6z M3 15h10v5H3z'
})
