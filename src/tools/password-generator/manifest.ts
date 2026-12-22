import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'password-generator',
  number: 56,
  name: 'Password generator',
  category: 'text',
  description: 'Strong random passwords and passphrases.',
  keywords: ['passphrase', 'random', 'secure password', 'generate'],
  accepts: { extensions: [] },
  icon: 'M8 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M12 12h10 M18 12v4 M21 12v3 M8 12h.1'
})
