import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'image-redact',
  number: 22,
  name: 'Redact',
  category: 'images',
  description: 'Cover private details with a solid box, blur or pixels.',
  keywords: ['censor', 'hide', 'black out', 'blur face', 'pixelate', 'privacy'],
  accepts: { extensions: IMAGE },
  icon: 'M3 5h18v14H3z M6 9h12v4H6z M8 9l-2 2 M12 9l-4 4 M16 9l-4 4 M18 11l-2 2 M6 16h7'
})
