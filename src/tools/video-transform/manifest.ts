import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-transform',
  number: 35,
  name: 'Crop, rotate, speed',
  category: 'media',
  description: 'Crop, resize or rotate a video, or change its speed.',
  keywords: ['crop video', 'resize video', 'rotate', 'speed up', 'slow motion', 'flip', 'portrait'],
  accepts: { extensions: VIDEO },
  icon: 'M6 3v12h12 M3 6h12v12 M17 4a5 5 0 0 1 4 5 M19 9h4 M19.3 7.3 21 9l1.7-1.7'
})
