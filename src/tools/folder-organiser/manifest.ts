import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'folder-organiser',
  number: 47,
  name: 'Folder organiser',
  category: 'files',
  description: 'Sort a messy folder by type or date, with a preview and undo.',
  keywords: ['tidy downloads', 'sort files', 'clean up folder', 'organize'],
  accepts: { extensions: [], folders: true },
  lane: 'light',
  history: false,
  icon: 'M3 6h7l2 2h9v11H3z M7 12h4 M7 15.5h4 M14 12h3 M14 15.5h3'
})
