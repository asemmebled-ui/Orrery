import { defineManifest } from '../../shared/manifest'

export default defineManifest({
  id: 'data-formatter',
  number: 50,
  name: 'Data formatter',
  category: 'text',
  description: 'Format, check and convert JSON, YAML, CSV and XML.',
  keywords: ['json formatter', 'prettify', 'yaml to json', 'csv to json', 'validate', 'minify'],
  accepts: { extensions: ['json', 'yaml', 'yml', 'csv', 'xml'] },
  lane: 'light',
  history: false,
  icon: 'M9 4C6 4 7 7 7 9s-1 3-3 3c2 0 3 1 3 3s-1 5 2 5 M15 4c3 0 2 3 2 5s1 3 3 3c-2 0-3 1-3 3s1 5-2 5 M12 9v.5 M12 14v.5'
})
