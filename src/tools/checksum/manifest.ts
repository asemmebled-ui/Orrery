import { defineManifest } from '../../shared/manifest'
import { ANY } from '../../shared/extensions'

export default defineManifest({
  id: 'checksum',
  number: 46,
  name: 'Checksums',
  category: 'files',
  description: 'Work out MD5, SHA-1 and SHA-256, and compare with a published value.',
  keywords: ['hash', 'md5', 'sha256', 'sha1', 'verify download', 'integrity', 'fingerprint'],
  accepts: { extensions: ANY },
  lane: 'light',
  icon: 'M9 3 7 21 M17 3l-2 18 M4 8.5h17 M3 15.5h17'
})
