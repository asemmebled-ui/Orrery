import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'scratchpad',
  number: 63,
  name: 'Scratchpad',
  category: 'everyday',
  description: 'Notes that save themselves.',
  keywords: ['notes', 'jot', 'memo', 'todo', 'sticky note'],
  accepts: { extensions: ['txt', 'md'] },
  icon: 'M5 4h14v11l-5 5H5z M14 20v-5h5 M8 8h8 M8 11.5h8 M8 15h3'
})
