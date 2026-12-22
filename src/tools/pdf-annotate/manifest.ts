import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-annotate',
  number: 11,
  name: 'Annotate and sign',
  category: 'pdf',
  description: 'Highlight, draw, add text, sign, and fill in forms.',
  keywords: ['sign pdf', 'signature', 'highlight', 'fill form', 'draw on pdf', 'comment'],
  accepts: { extensions: ['pdf'] },
  icon: 'M4 17c3-6 5-9 6-8s-3 7-1 7 3-4 4-4 0 3 2 3 M15 7l4-4 2 2-4 4-3 1z M4 21h16'
})
