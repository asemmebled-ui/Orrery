import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-compress',
  number: 7,
  name: 'Compress PDF',
  category: 'pdf',
  description: 'Make a PDF smaller, and see how much you saved.',
  keywords: ['make smaller', 'shrink', 'reduce size', 'optimise', 'email'],
  accepts: { extensions: ['pdf'] },
  icon: 'M5 3h14v18H5z M12 5v5 M9.5 7.5 12 10l2.5-2.5 M12 19v-5 M9.5 16.5 12 14l2.5 2.5'
})
