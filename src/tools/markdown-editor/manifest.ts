import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'markdown-editor',
  number: 51,
  name: 'Markdown editor',
  category: 'text',
  description: 'Write Markdown with live preview and LaTeX maths.',
  keywords: ['md', 'notes', 'latex', 'maths', 'math', 'write', 'export pdf'],
  accepts: { extensions: ['md', 'markdown', 'txt'] },
  lane: 'light',
  history: false,
  icon: 'M2.5 6h19v12h-19z M5.5 15V9l3 3 3-3v6 M16.5 9v6 M14 12.5l2.5 2.5 2.5-2.5'
})
