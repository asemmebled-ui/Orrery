import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'unit-converter',
  number: 61,
  name: 'Unit converter',
  category: 'everyday',
  description: 'Everyday, physics and astronomy units, down to eV and parsecs.',
  keywords: ['convert units', 'miles to km', 'parsec', 'light year', 'au', 'electronvolt', 'temperature', 'kg to lb'],
  accepts: { extensions: [] },
  icon: 'M3 9h18v7H3z M6 9v3 M9 9v4 M12 9v3 M15 9v4 M18 9v3 M7 5h10 M15 3l2 2-2 2 M9 3 7 5l2 2'
})
