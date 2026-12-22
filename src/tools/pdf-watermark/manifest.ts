import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-watermark',
  number: 12,
  name: 'Watermark and numbers',
  category: 'pdf',
  description: 'Stamp a watermark or page numbers on every page.',
  keywords: ['page numbers', 'stamp', 'confidential', 'draft', 'numbering'],
  accepts: { extensions: ['pdf'] },
  icon: 'M5 3h9l5 5v13H5z M14 3v5h5 M8 16l6-6 M10 18l5-5 M8 18h.5'
})
