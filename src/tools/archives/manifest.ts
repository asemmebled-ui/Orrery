import { defineManifest } from '../../shared/manifest'
import { ANY } from '../../shared/extensions'

export default defineManifest({
  id: 'archives',
  number: 45,
  name: 'Archives',
  category: 'files',
  description: 'Make and open ZIP and 7z, and unpack RAR.',
  keywords: ['zip', 'unzip', 'rar', '7z', 'extract', 'unpack', 'compress folder'],
  accepts: { extensions: ANY, folders: true },
  history: false,
  icon: 'M4 7h16v14H4z M3 3h18v4H3z M12 7v2 M12 11v2 M10.5 15h3v3h-3z'
})
