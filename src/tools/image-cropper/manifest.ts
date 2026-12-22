import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-cropper',
  number: 14,
  name: 'Cropper',
  category: 'images',
  description: 'Crop, straighten and rotate, freely or to a set ratio.',
  keywords: ['crop image', 'cut', 'circle', 'profile picture', 'straighten', 'rotate', 'aspect ratio'],
  accepts: { extensions: IMAGE },
  icon: 'M7 2v15h15 M2 7h15v15 M10 14l4-4'
})
