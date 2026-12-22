import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-viewer',
  number: 1,
  name: 'PDF viewer',
  category: 'pdf',
  description: 'Read PDFs in tabs, with search, an outline and a dark reading mode.',
  keywords: ['open read view pdf', 'book', 'document reader', 'night mode'],
  accepts: { extensions: ['pdf'] },
  keepsFiles: true,
  icon: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2z M12 6v14 M6 8h3 M6 11h3 M15 8h3 M15 11h3'
})
