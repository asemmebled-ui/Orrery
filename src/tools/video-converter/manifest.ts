import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-converter',
  number: 31,
  name: 'Video converter',
  category: 'media',
  description: 'Convert between MP4, MKV, WebM and MOV.',
  keywords: ['convert video', 'mkv to mp4', 'mov to mp4', 'change format', 'codec'],
  accepts: { extensions: VIDEO },
  icon: 'M3 7h11v10H3z M14 11l6-4v10l-6-4 M6 4h6 M10.5 2.5 12 4l-1.5 1.5 M11 20H5 M6.5 18.5 5 20l1.5 1.5'
})
