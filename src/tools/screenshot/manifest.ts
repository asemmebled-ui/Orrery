import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'screenshot',
  number: 59,
  name: 'Screenshot',
  category: 'everyday',
  description: 'Capture a region with a hotkey, then mark it up.',
  keywords: ['screen capture', 'snip', 'arrow', 'annotate', 'screen grab'],
  accepts: { extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
  lane: 'light',
  history: false,
  icon: 'M3 8V4h4 M17 4h4v4 M21 16v4h-4 M7 20H3v-4 M8 15l7-7 M10.5 8H15v4.5'
})
