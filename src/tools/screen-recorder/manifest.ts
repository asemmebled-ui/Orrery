import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'screen-recorder',
  number: 41,
  name: 'Screen recorder',
  category: 'media',
  description: 'Record a screen, window or region, with sound.',
  keywords: ['record screen', 'capture video', 'obs', 'microphone', 'gameplay'],
  accepts: { extensions: [] },
  history: false,
  icon: 'M3 4h18v13H3z M8 21h8 M12 17v4 M9.5 10.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0z'
})
