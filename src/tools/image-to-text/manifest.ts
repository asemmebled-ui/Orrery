import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-to-text',
  number: 25,
  name: 'Image to text',
  category: 'images',
  description: 'Read the words in a picture or pasted screenshot.',
  keywords: ['ocr', 'copy text from image', 'screenshot text', 'recognise text', 'extract text'],
  accepts: { extensions: IMAGE },
  icon: 'M3 4h11v9H3z M3 11l3-3 5 5 M14 17h7 M14 21h5 M17 4v9 M14.5 10.5 17 13l2.5-2.5'
})
