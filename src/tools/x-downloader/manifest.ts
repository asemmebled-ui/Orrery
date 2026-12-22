import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'x-downloader',
  number: 27,
  name: 'X / Twitter video',
  category: 'downloads',
  description: 'Save the video from a post on X.',
  keywords: ['download twitter video', 'tweet', 'x.com', 'save clip'],
  accepts: { extensions: [], urls: ['x.com', 'twitter.com', 't.co'] },
  lane: 'net',
  icon: 'M5 4l14 16 M19 4l-5.5 6.3 M10.5 13.7 5 20 M12 17v5 M9.5 19.5 12 22l2.5-2.5'
})
