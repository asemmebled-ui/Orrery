import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'gif-maker',
  number: 34,
  name: 'GIF maker',
  category: 'media',
  description: 'Turn part of a video into a clean, small GIF.',
  keywords: ['video to gif', 'animated', 'meme', 'loop'],
  accepts: { extensions: VIDEO },
  icon: 'M3 5h18v14H3z M10 10H7v4h3v-2H9 M13 10v4 M16 14v-4h3 M16 12h2'
})
