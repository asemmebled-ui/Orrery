import { useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import type { FileInfo } from '../../shared/ipc'
import { openPdf } from './pdf'

export interface OpenPdf { doc: PDFDocumentProxy | null; problem: 'locked' | 'damaged' | null }
const NOTHING: OpenPdf = { doc: null, problem: null }

/** Opens PDFs for showing pages, and closes them when they leave the list. */
export function usePdfs(files: FileInfo[]): Record<string, OpenPdf> {
  const tasks = useRef(new Map<string, Promise<PDFDocumentLoadingTask>>())
  const [open, setOpen] = useState<Record<string, OpenPdf>>({})
  useEffect(() => {
    const mine = tasks.current
    const wanted = new Set(files.map((f) => f.url))
    for (const [url, task] of mine) if (!wanted.has(url)) { mine.delete(url); void task.then((t) => t.destroy()).catch(() => {}) }
    for (const f of files) {
      if (mine.has(f.url)) continue
      const task = openPdf(f.url, f.size)
      mine.set(f.url, task)
      const tell = (o: OpenPdf): void => { if (mine.get(f.url) === task) setOpen((all) => ({ ...all, [f.url]: o })) }
      task.then((t) => t.promise).then((doc) => tell({ doc, problem: null }), (e: unknown) => tell({ doc: null, problem: (e as Error | null)?.name === 'PasswordException' ? 'locked' : 'damaged' }))
    }
  }, [files])
  useEffect(() => {
    const mine = tasks.current
    return () => {
      for (const task of mine.values()) void task.then((t) => t.destroy()).catch(() => {})
      mine.clear()
    }
  }, [])
  return open
}

export function usePdf(file: FileInfo | undefined): OpenPdf {
  const url = file?.url
  const size = file?.size
  // Only the address and size matter, so a new object for the same file does not reopen it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => (file ? [file] : []), [url, size])
  const open = usePdfs(list)
  return (url && open[url]) || NOTHING
}
