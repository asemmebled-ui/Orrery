import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-merge',
  number: 4,
  name: 'Merge',
  category: 'pdf',
  description: 'Join several PDFs into one, in the order you choose.',
  keywords: ['combine pdf', 'join', 'put together', 'append'],
  accepts: { extensions: ['pdf'] },
  icon: 'M4 3h8v7H4z M4 14h8v7H4z M12 6.5h4v5.5h4 M12 17.5h4V12 M18 9.5l2.5 2.5-2.5 2.5'
})
