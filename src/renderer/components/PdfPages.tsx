import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { FileInfo, JobView } from '../../shared/ipc'
import type { ToolManifest } from '../../shared/manifest'
import { drawPage, inTurn } from '../lib/pdf'
import { usePdf, type OpenPdf } from '../lib/pdfs'
import { useUi } from '../lib/store'
import { EmptyWell, FileStrip, JobStage } from './ToolFrame'

/** One page. It is drawn when it scrolls into view. */
export function PageCanvas({ doc, page, width, fill }: { doc: PDFDocumentProxy; page: number; width: number; /** Take the size of the box around it. */ fill?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current!
    let gone = false
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      seen.disconnect()
      void inTurn(async () => {
        if (gone) return
        const p = await doc.getPage(page)
        // Draw off screen, so a page being replaced never flashes white.
        const fresh = document.createElement('canvas')
        await drawPage(p, fresh, width)
        if (gone) return
        c.width = fresh.width
        c.height = fresh.height
        c.getContext('2d')!.drawImage(fresh, 0, 0)
        c.dataset['ready'] = 'true'
      }).catch(() => { /* closed while drawing */ })
    }, { rootMargin: '250px' })
    seen.observe(c)
    return () => { gone = true; seen.disconnect() }
  }, [doc, page, width])
  return <canvas ref={canvas} className="page-canvas" style={fill ? undefined : { width }} />
}

export function useRoom(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [room, setRoom] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!ref.current) return
    const watch = new ResizeObserver(([e]) => { if (e) setRoom({ width: e.contentRect.width, height: e.contentRect.height }) })
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [ref])
  return room
}

/** A whole page, as large as the space allows. */
export function PageFit({ doc, page, wide, children }: { doc: PDFDocumentProxy | null; page: number; /** Fill the width and scroll, instead of showing the whole page. */ wide?: boolean; children?: (size: { width: number; height: number; scale: number }) => ReactNode }) {
  const room = useRef<HTMLDivElement>(null)
  const space = useRoom(room)
  const [size, setSize] = useState<{ doc: PDFDocumentProxy; page: number; width: number; height: number } | null>(null)
  useEffect(() => {
    if (!doc) return
    let gone = false
    void doc.getPage(page).then((p) => { const v = p.getViewport({ scale: 1 / p.userUnit }); if (!gone) setSize({ doc, page, width: v.width, height: v.height }) }).catch(() => {})
    return () => { gone = true }
  }, [doc, page])
  const scale = size && space.width ? Math.min(space.width / size.width, wide ? Infinity : space.height / size.height) : 0
  return (
    <div className="page-fit" data-wide={wide} ref={room}>
      {size && scale > 0 && (
        <div className="sheet-paper" style={{ width: size.width * scale, height: size.height * scale }}>
          <PageCanvas doc={size.doc} page={size.page} width={Math.floor(size.width * scale)} />
          {children?.({ width: size.width, height: size.height, scale })}
        </div>
      )}
    </div>
  )
}

/** The same, for a PDF a lookup has just made. */
export function PdfPreview({ file, page = 1 }: { file: FileInfo | undefined; page?: number }) {
  return <PageFit doc={usePdf(file).doc} page={page} />
}

export function PageStep({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  return (
    <div className="page-step">
      <button className="btn small" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="mono">Page {page} of {pages}</span>
      <button className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  )
}

/** The work area of a tool that handles one PDF at a time: empty, locked, damaged, busy and finished states. */
export function PdfStage({ tool, title, job, files, current, pdf, children }: { tool: ToolManifest; title: string; job: JobView | undefined; files: FileInfo[]; current: FileInfo | undefined; pdf: OpenPdf; children: ReactNode }) {
  if (job) return <JobStage job={job} onReset={() => useUi.getState().setToolJob(tool.id, null)} />
  if (!current) return <EmptyWell tool={tool} title={title} />
  return (
    <>
      {pdf.problem === 'locked' ? (
        <div className="outcome"><h2 className="display">This PDF is locked</h2><p>Remove its password first, then use the unlocked copy.</p><button className="btn" onClick={() => useUi.getState().openTool('pdf-unlocker', [current])}>Open the Unlocker</button></div>
      ) : pdf.problem ? <div className="outcome"><h2 className="display">This PDF could not be opened</h2><p>It may be damaged, or not really a PDF.</p></div> : children}
      <FileStrip tool={tool} files={files} current={current.path} onPick={(f) => useUi.getState().pick(tool.id, f.path)} />
    </>
  )
}
export const pdfWhy = (current: FileInfo | undefined, pdf: OpenPdf): string | undefined => (!current ? 'Add a PDF first.' : pdf.problem === 'locked' ? 'This PDF is locked.' : pdf.problem ? 'This PDF could not be opened.' : !pdf.doc ? 'Opening the PDF.' : undefined)
