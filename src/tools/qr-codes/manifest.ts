import { defineManifest } from '../../shared/manifest'
import { IMAGE } from '../../shared/extensions'

export default defineManifest({
  id: 'qr-codes',
  number: 55,
  name: 'QR codes',
  category: 'text',
  description: 'Make a QR code, or read one from a picture.',
  keywords: ['qr code', 'scan qr', 'wifi code', 'barcode'],
  accepts: { extensions: IMAGE },
  lane: 'light',
  history: false,
  icon: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M7 7h.1 M17 7h.1 M7 17h.1 M14 14h2v2 M20 14v2h-2 M14 20v-1.5 M17 20h3v-1.5'
})
