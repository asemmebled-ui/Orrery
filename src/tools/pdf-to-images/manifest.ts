import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-to-images',
  number: 8,
  name: 'PDF to images',
  category: 'pdf',
  description: 'Turn pages into PNG or JPG at the DPI you choose.',
  keywords: ['convert pdf to jpg', 'pdf to png', 'export pages', 'picture'],
  accepts: { extensions: ['pdf'] },
  icon: 'M3 3h8v10H3z M13 11h8v10h-8z M13 18l3-3 5 5 M14 6h4v2 M10 18H6v-2'
})
