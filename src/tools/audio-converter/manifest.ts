import { defineManifest } from '../../shared/manifest'
import { AUDIO } from '../../shared/extensions'

export default defineManifest({
  id: 'audio-converter',
  number: 39,
  name: 'Audio converter',
  category: 'media',
  description: 'Convert and trim sound, with its waveform in view.',
  keywords: ['convert audio', 'wav to mp3', 'flac', 'trim audio', 'cut song', 'waveform'],
  accepts: { extensions: AUDIO },
  icon: 'M3 11v2 M6 8v8 M9 4v16 M12 9v6 M15 6v12 M18 9v6 M21 11v2'
})
