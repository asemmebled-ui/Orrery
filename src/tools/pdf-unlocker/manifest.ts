import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'pdf-unlocker',
  number: 2,
  name: 'Unlocker',
  category: 'pdf',
  description: 'Remove a password you know, or lift print and copy limits.',
  keywords: ['remove password', 'unlock pdf', 'decrypt', 'restrictions', 'printing not allowed'],
  accepts: { extensions: ['pdf'] },
  history: false,
  icon: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2 M12 15v3'
})
