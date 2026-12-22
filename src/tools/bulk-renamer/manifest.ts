import { defineManifest } from '../../shared/manifest'
import { ANY } from '../../shared/extensions'

export default defineManifest({
  id: 'bulk-renamer',
  number: 42,
  name: 'Bulk renamer',
  category: 'files',
  description: 'Rename many files by pattern, and undo it if you need to.',
  keywords: ['batch rename', 'find and replace names', 'number files', 'rename photos'],
  accepts: { extensions: ANY },
  lane: 'light',
  history: false,
  icon: 'M4 5h10 M4 10h6 M4 15h5 M12 19l1-4 7-7 3 3-7 7z M18 10l3 3'
})
