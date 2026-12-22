import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'disk-map',
  number: 44,
  name: 'Disk map',
  category: 'files',
  description: 'See what is filling a drive, as a map you can walk through.',
  keywords: ['disk space', 'treemap', 'what is taking space', 'storage', 'windirstat', 'big files'],
  accepts: { extensions: [], folders: true },
  lane: 'light',
  history: false,
  icon: 'M3 4h18v16H3z M12 4v16 M12 11h9 M16.5 11v9 M3 14h9 M7 14v6'
})
