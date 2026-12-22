import type { FileInfo } from '../../shared/ipc'
import type { ToolManifest } from '../../shared/manifest'
import { plural } from '../../shared/format'
import { useQuery } from '../lib/query'
import { call, useUi } from '../lib/store'
import { GLYPH, Icon } from './Icon'

export async function pickFolder(tool: ToolManifest): Promise<void> {
  const path = await call('files:pickFolder')
  const got = path && await call('files:describe', [path])
  if (got) useUi.getState().addToolFiles(tool.id, got)
}
export function FolderWell({ tool, title, text }: { tool: ToolManifest; title: string; text: string }) {
  const over = useUi((s) => s.dragging !== null)
  return (
    <div className="well" data-over={over}>
      <span className="figure"><Icon path={tool.icon} size={58} /></span>
      <h2 className="display">{over ? 'Let go to add' : title}</h2>
      <p>{text}</p>
      <button className="btn" onClick={() => void pickFolder(tool)}>Choose a folder</button>
    </div>
  )
}
export function FolderStrip({ tool, folders }: { tool: ToolManifest; folders: FileInfo[] }) {
  return (
    <div className="strip">
      {folders.map((f) => (
        <div className="item" key={f.path}>
          <span className="pick truncate" title={f.path}><Icon path={GLYPH.folder} size={16} /> {f.path}</span>
          <button className="icon-btn" aria-label={`Remove ${f.name}`} title="Remove from the list" onClick={() => useUi.getState().removeToolFile(tool.id, f.path)}><Icon path={GLYPH.close} size={14} /></button>
        </div>
      ))}
      <button className="btn small" onClick={() => void pickFolder(tool)}><Icon path={GLYPH.add} size={14} />Add a folder</button>
    </div>
  )
}

interface Undoable { id: string; at: number; title: string; count: number }
/** Earlier renames and moves that can still be put back. */
export function UndoList({ toolId, onUndo, after }: { toolId: string; onUndo: (id: string) => void; /** Changes when the list may have changed. */ after?: string }) {
  const past = useQuery<Undoable[]>(toolId, 'history', { after: after ?? '' })
  if (!past.data?.length) return null
  return (
    <div className="field">
      <span className="label">Undo</span>
      {past.data.slice(0, 4).map((u) => (
        <div className="setting-row" key={u.id}>
          <div className="truncate" title={u.title}>{u.title}<small>{plural(u.count, 'file')}, {new Date(u.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
          <button className="btn small" onClick={() => onUndo(u.id)}>Undo</button>
        </div>
      ))}
    </div>
  )
}
