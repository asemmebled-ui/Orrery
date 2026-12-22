import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'text-compare',
  number: 49,
  name: 'Text compare',
  category: 'text',
  description: 'See what changed between two texts.',
  keywords: ['diff', 'difference', 'compare files', 'what changed'],
  accepts: { extensions: ['txt', 'md', 'json', 'csv', 'xml', 'yaml', 'yml', 'js', 'ts', 'css', 'html', 'py'] },
  lane: 'light',
  history: false,
  icon: 'M3 4h7v16H3z M14 4h7v16h-7z M5 8h3 M5 12h3 M16 8h3 M16 15h3 M12 2v20'
})
