import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-organiser',
  number: 6,
  name: 'Page organiser',
  category: 'pdf',
  description: 'Reorder, rotate, delete and insert pages on a grid.',
  keywords: ['reorder pages', 'rotate pdf', 'delete pages', 'insert', 'arrange', 'organizer'],
  accepts: { extensions: ['pdf'] },
  icon: 'M4 4h6v7H4z M14 4h6v7h-6z M4 15h6v5H4z M14 17.5h6 M17 14.5v6'
})
