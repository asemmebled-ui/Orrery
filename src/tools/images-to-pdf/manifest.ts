import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'images-to-pdf',
  number: 9,
  name: 'Images to PDF',
  category: 'pdf',
  description: 'Bind pictures into one PDF, with page size and margins.',
  keywords: ['jpg to pdf', 'png to pdf', 'photos to pdf', 'combine images'],
  accepts: { extensions: IMAGE },
  icon: 'M3 4h9v8H3z M3 10l3-3 6 5 M12 15h9v6h-9z M7.5 15v3H9.5 M16 6h2.5v6'
})
