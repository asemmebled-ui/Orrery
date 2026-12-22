import { defineManifest } from '../../shared/manifest'
import { VIDEO } from '../../shared/extensions'

export default defineManifest({
  id: 'video-subtitles',
  number: 38,
  name: 'Subtitles',
  category: 'media',
  description: 'Add subtitles as a track, or burn them into the picture.',
  keywords: ['captions', 'srt', 'burn in', 'hardsub', 'add subtitles'],
  accepts: { extensions: [...VIDEO, ...['srt', 'vtt', 'ass']] },
  icon: 'M3 5h18v14H3z M6 12h4 M12 12h6 M6 15.5h7 M15 15.5h3'
})
