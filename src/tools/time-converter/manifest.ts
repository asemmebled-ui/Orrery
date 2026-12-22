import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'time-converter',
  number: 57,
  name: 'Time converter',
  category: 'text',
  description: 'Turn timestamps into dates, and compare time zones.',
  keywords: ['timestamp', 'unix time', 'epoch', 'time zone', 'timezone', 'utc', 'date'],
  accepts: { extensions: [] },
  icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M3 12h18 M12 3v18 M12 12l4-5'
})
