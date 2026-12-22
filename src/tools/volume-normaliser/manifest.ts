import { defineManifest } from '../../shared/manifest'
import { AUDIO, VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'volume-normaliser',
  number: 40,
  name: 'Volume normaliser',
  category: 'media',
  description: 'Bring quiet and loud recordings to the same level.',
  keywords: ['make louder', 'loudness', 'normalize audio', 'volume', 'quiet'],
  accepts: { extensions: [...AUDIO, ...VIDEO] },
  icon: 'M3 9h4l5-4v14l-5-4H3z M15 12h6 M15 8h4 M15 16h4'
})
