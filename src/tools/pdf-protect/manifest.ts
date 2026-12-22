import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-protect',
  number: 3,
  name: 'Protect',
  category: 'pdf',
  description: 'Add a password and set what readers may do.',
  keywords: ['lock pdf', 'add password', 'encrypt', 'permissions', 'secure'],
  accepts: { extensions: ['pdf'] },
  history: false,
  icon: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4 M12 15v3'
})
