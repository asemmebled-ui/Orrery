import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatBytes, plural, shortenName } from '../../shared/format'
import type { FileInfo } from '../../shared/ipc'
import type { PdfSummary } from '../../shared/pdf'
import { Field } from '../../renderer/components/controls'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { PdfThumb } from '../../renderer/components/PdfThumb'
import { EmptyWell, JobStage, pickInto, ToolFrame, useTool } from '../../renderer/components/ToolFrame'
import { useQuery } from '../../renderer/lib/query'
import { useUi } from '../../renderer/lib/store'
import tool from './manifest'

export default function Merge() {
  const { files, job, busy, start } = useTool(tool)
  const [name, setName] = useState('')
  const [dragged, setDragged] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const { moveToolFile } = useUi.getState()

  const drag = (e: PointerEvent, from: number): void => {
    if (!dragged) return
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-index]')
    const to = over && list.current?.contains(over) ? Number(over.dataset['index']) : from
    if (to !== from) moveToolFile(tool.id, from, to)
  }
  const byKey = (e: KeyboardEvent, from: number): void => {
    const to = e.key === 'ArrowUp' ? from - 1 : e.key === 'ArrowDown' ? from + 1 : null
    if (to === null || to < 0 || to >= files.length) return
    e.preventDefault()
    moveToolFile(tool.id, from, to)
  }
  const first = files[0]?.name.replace(/\.pdf$/i, '') ?? ''

  return (
    <ToolFrame
      tool={tool}
      action={{
        label: files.length > 1 ? `Merge ${files.length} PDFs` : 'Merge', disabled: files.length < 2 || busy, why: files.length < 2 ? 'Add at least two PDFs.' : undefined,
        run: () => void start({ name })
      }}
      settings={
        <>
          <Field label="Name of the new PDF">{(id) => <input id={id} className="input" spellCheck={false} maxLength={150} placeholder={first ? shortenName(`${first}-merged`, 34) : ''} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          {files.length > 1 && (
            <div><button className="btn small" onClick={() => {
              const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
              useUi.setState((s) => ({ toolFiles: { ...s.toolFiles, [tool.id]: sorted } }))
            }}>Sort by name</button></div>
          )}
          <p className="aside">Drag the handle to change the order, or focus it and press the up and down arrows. Bookmarks inside the originals are not carried over.</p>
        </>
      }
    >
      {job ? <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} /> : !files.length ? <EmptyWell tool={tool} title="Add PDFs to join" /> : (
        <div className="papers">
          <ul ref={list}>
            {files.map((f, i) => (
              <li key={f.path} data-index={i} data-dragged={dragged === f.path}>
                <button
                  className="grip" aria-label={`Move ${f.name}, now ${i + 1} of ${files.length}`} title="Drag to reorder"
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragged(f.path) }} onPointerMove={(e) => drag(e, i)}
                  onPointerUp={() => setDragged(null)} onPointerCancel={() => setDragged(null)} onKeyDown={(e) => byKey(e, i)}
                >
                  <span className="mono">{i + 1}</span><Icon path="M8 7h8 M8 12h8 M8 17h8" size={16} />
                </button>
                <Row file={f} />
              </li>
            ))}
          </ul>
          <button className="btn small" onClick={() => void pickInto(tool)}><Icon path={GLYPH.add} size={14} />Add</button>
        </div>
      )}
    </ToolFrame>
  )
}

function Row({ file }: { file: FileInfo }) {
  const { data, error } = useQuery<PdfSummary>(tool.id, 'inspect', { path: file.path })
  return (
    <>
      <PdfThumb url={file.url} size={file.size} width={54} skip={!data?.opens} />
      <div>
        <div className="truncate" title={file.path}>{shortenName(file.name, 60)}</div>
        <div className="mono dim">{[data?.pages && plural(data.pages, 'page'), formatBytes(file.size)].filter(Boolean).join(', ')}</div>
        {error && <div className="state" data-tone="bad">{error.message}</div>}
        {data?.state === 'locked' && <div className="state" data-tone="bad">Locked. <button className="link" onClick={() => useUi.getState().openTool('pdf-unlocker', [file])}>Unlock it first</button></div>}
      </div>
      <button className="icon-btn" aria-label={`Remove ${file.name}`} title="Remove from the list" onClick={() => useUi.getState().removeToolFile(tool.id, file.path)}><Icon path={GLYPH.close} size={14} /></button>
    </>
  )
}
