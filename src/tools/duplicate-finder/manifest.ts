import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'duplicate-finder',
  number: 43,
  name: 'Duplicate finder',
  category: 'files',
  description: 'Find identical files by their contents, not their names.',
  keywords: ['duplicates', 'same file', 'free space', 'copies'],
  accepts: { extensions: [], folders: true },
  history: false,
  icon: 'M4 4h10v12H4z M10 8h10v12H10z M13 12h4 M13 15.5h4'
})
