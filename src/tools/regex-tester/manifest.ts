import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'regex-tester',
  number: 52,
  name: 'Regex tester',
  category: 'text',
  description: 'Try a regular expression and read what it means.',
  keywords: ['regular expression', 'pattern', 'match', 'regexp'],
  accepts: { extensions: [] },
  icon: 'M4 18h2 M9 18h2 M16 5v9 M12 7.2l8 4.6 M20 7.2l-8 4.6'
})
