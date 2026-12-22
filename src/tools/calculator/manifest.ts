import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'calculator',
  number: 62,
  name: 'Calculator',
  category: 'everyday',
  description: 'Scientific, with history, constants and graphs.',
  keywords: ['calc', 'maths', 'math', 'graph', 'sin cos', 'equation', 'plot'],
  accepts: { extensions: [] },
  icon: 'M4 3h16v18H4z M7 6h10v4H7z M8 14h.1 M12 14h.1 M16 14h.1 M8 18h.1 M12 18h.1 M16 18h.1'
})
