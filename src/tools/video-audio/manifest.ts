import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-audio',
  number: 36,
  name: 'Extract or replace audio',
  category: 'media',
  description: 'Take the sound out of a video, or put new sound in.',
  keywords: ['video to mp3', 'remove sound', 'mute', 'add music', 'soundtrack', 'extract audio'],
  accepts: { extensions: VIDEO },
  icon: 'M3 5h12v9H3z M7 8v3l3-1.5z M20 9v8.5 M20 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M20 9l2 1.5 M6 18h6'
})
