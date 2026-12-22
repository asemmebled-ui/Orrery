import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'playlist-downloader',
  number: 30,
  name: 'Playlists and extras',
  category: 'downloads',
  description: 'Pick items from a playlist, or save subtitles and thumbnails.',
  keywords: ['download playlist', 'subtitles', 'captions', 'thumbnail', 'channel', 'srt'],
  accepts: { extensions: [], urls: 'any' },
  lane: 'net',
  icon: 'M4 5h12 M4 10h12 M4 15h7 M18 12v9 M15 18l3 3 3-3 M20 5h.5 M20 9h.5'
})
