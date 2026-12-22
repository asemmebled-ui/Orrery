import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-join',
  number: 37,
  name: 'Join clips',
  category: 'media',
  description: 'Join several clips into one video.',
  keywords: ['merge videos', 'combine clips', 'concatenate', 'stitch'],
  accepts: { extensions: VIDEO },
  icon: 'M2 7h8v10H2z M14 7h8v10h-8z M10 12h4 M12 9.5v5'
})
