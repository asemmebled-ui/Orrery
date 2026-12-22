import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'encoder',
  number: 53,
  name: 'Encoder and decoder',
  category: 'text',
  description: 'Base64, URL, HTML, hex and JWT, both ways.',
  keywords: ['base64', 'url encode', 'decode', 'jwt', 'hex', 'html entities', 'token'],
  accepts: { extensions: [] },
  icon: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M13.5 5l-3 14'
})
