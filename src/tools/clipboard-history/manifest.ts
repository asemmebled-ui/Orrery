import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'clipboard-history',
  number: 60,
  name: 'Clipboard history',
  category: 'everyday',
  description: 'Search and pin what you copied. Off until you turn it on.',
  keywords: ['copied', 'paste history', 'clipboard manager'],
  accepts: { extensions: [] },
  icon: 'M6 5h12v16H6z M9 3h6v4H9z M9 11h6 M9 14.5h6 M9 18h3'
})
