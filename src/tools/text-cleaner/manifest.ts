import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'text-cleaner',
  number: 54,
  name: 'Text cleaner',
  category: 'text',
  description: 'Change case, tidy spaces, sort, dedupe and count words.',
  keywords: ['word count', 'uppercase', 'lowercase', 'remove duplicates', 'sort lines', 'whitespace', 'character count'],
  accepts: { extensions: ['txt'] },
  lane: 'light',
  history: false,
  icon: 'M4 6h16 M4 10.5h10 M4 15h7 M14 20l6-8 M12.5 18.5l4 3 M15 16l4 3'
})
