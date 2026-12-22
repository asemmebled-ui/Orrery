import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-ocr',
  number: 10,
  name: 'OCR',
  category: 'pdf',
  description: 'Make a scan searchable, or take out its text.',
  keywords: ['searchable', 'scan to text', 'recognise text', 'copy text from scan'],
  accepts: { extensions: ['pdf'] },
  icon: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M8 9h8 M12 9v7'
})
