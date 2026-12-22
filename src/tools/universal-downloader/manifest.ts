import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'universal-downloader',
  number: 28,
  name: 'Universal downloader',
  category: 'downloads',
  description: 'Save video from TikTok, Instagram, Twitch and many more.',
  keywords: ['download video', 'reddit', 'tiktok', 'instagram', 'vimeo', 'twitch', 'facebook', 'any site'],
  accepts: { extensions: [], urls: 'any' },
  lane: 'net',
  icon: 'M12 3a8 8 0 1 1 0 16 8 8 0 0 1 0-16z M4 11h16 M12 3c-3 2.5-3 13.5 0 16 M12 3c3 2.5 3 13.5 0 16 M9.5 20 12 22.5 14.5 20'
})
