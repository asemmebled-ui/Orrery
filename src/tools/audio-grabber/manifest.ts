import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'audio-grabber',
  number: 29,
  name: 'Audio grabber',
  category: 'downloads',
  description: 'Save only the sound, with cover art and tags.',
  keywords: ['youtube to mp3', 'download music', 'song', 'm4a', 'flac', 'opus', 'podcast'],
  accepts: { extensions: [], urls: 'any' },
  lane: 'net',
  icon: 'M9 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M9 17V5l9-2v7 M18 13v8 M15.5 18.5 18 21l2.5-2.5'
})
