import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-split',
  number: 5,
  name: 'Split and extract',
  category: 'pdf',
  description: 'Take out pages by range, by selection, or every few pages.',
  keywords: ['split pdf', 'separate', 'extract pages', 'cut pdf'],
  accepts: { extensions: ['pdf'] },
  icon: 'M12 5h8v5h-8z M12 14h8v5h-8z M4 12h4 M12 7.5H8v9h4'
})
