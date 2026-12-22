import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'background-remover',
  number: 17,
  name: 'Background remover',
  category: 'images',
  description: 'Cut out the subject with a model that runs on this PC.',
  keywords: ['remove background', 'transparent', 'cutout', 'cut out', 'white background'],
  accepts: { extensions: IMAGE },
  lane: 'ai',
  icon: 'M12 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M5 20c0-4 3-6 7-6s7 2 7 6 M3 4v2 M3 9v2 M3 14v2 M21 4v2 M21 9v2 M21 14v2'
})
