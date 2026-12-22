import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'youtube-downloader',
  number: 26,
  name: 'YouTube downloader',
  category: 'downloads',
  description: 'Paste a link, choose the quality, save the video or its sound.',
  keywords: ['download youtube', 'yt', 'save video', 'mp4', 'mp3'],
  accepts: { extensions: [], urls: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'] },
  lane: 'net',
  icon: 'M3 6h18v12H3z M10 9.5v5l4.5-2.5z M8 21h8'
})
