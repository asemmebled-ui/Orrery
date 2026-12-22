import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-trimmer',
  number: 32,
  name: 'Trimmer',
  category: 'media',
  description: 'Cut a clip out of a video, fast or frame by frame.',
  keywords: ['cut video', 'trim', 'clip', 'shorten', 'split video'],
  accepts: { extensions: VIDEO },
  icon: 'M3 7h18v10H3z M8 4v16 M16 4v16 M8 12h8 M6.5 4h3 M14.5 4h3 M6.5 20h3 M14.5 20h3'
})
