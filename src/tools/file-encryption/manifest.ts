import { defineManifest } from '../../shared/manifest'
import { ANY } from '../../shared/extensions'

export default defineManifest({
  id: 'file-encryption',
  number: 48,
  name: 'File encryption',
  category: 'files',
  description: 'Lock a file with a password using AES-256.',
  keywords: ['encrypt', 'decrypt', 'password protect file', 'secret', 'secure', 'lock file'],
  accepts: { extensions: ANY },
  history: false,
  icon: 'M12 2.5 20 6v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z M10 11a2 2 0 1 1 3 1.7V16h-2v-3.3A2 2 0 0 1 10 11z'
})
