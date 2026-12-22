import { formatBytes, plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import { useUi } from '../lib/store'
import { GLYPH, Icon } from './Icon'
import { PdfThumb } from './PdfThumb'

/** One PDF in a list, with a line that says where it stands. */
export function PaperRow({ toolId, file, pages, hidden, tone, text }: { toolId: string; file: FileInfo; pages?: number | null; hidden: boolean; tone: '' | 'good' | 'bad'; text: string }) {
  return (
    <li>
      <PdfThumb url={file.url} size={file.size} width={54} skip={hidden} />
      <div>
        <div className="truncate" title={file.path}>{shortenName(file.name, 60)}</div>
        <div className="mono dim">{[pages && plural(pages, 'page'), formatBytes(file.size)].filter(Boolean).join(', ')}</div>
        <div className="state" data-tone={tone} role="status">{text}</div>
      </div>
      <button className="icon-btn" aria-label={`Remove ${file.name}`} title="Remove from the list" onClick={() => useUi.getState().removeToolFile(toolId, file.path)}><Icon path={GLYPH.close} size={14} /></button>
    </li>
  )
}
