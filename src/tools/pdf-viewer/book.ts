import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import type { FileInfo } from '../../shared/ipc'
import { imagesUrl, openPdf, pdfjs } from '../../renderer/lib/pdf'

export interface OutlineItem { title: string; dest: unknown; items: OutlineItem[] }
export interface BookState {
  status: 'loading' | 'locked' | 'failed' | 'ready'
  /** The last password typed was wrong. */
  wrong: boolean
  problem: string
  page: number
  pages: number
  scale: number
  outline: OutlineItem[]
  find: { query: string; current: number; total: number; busy: boolean }
}
interface Place { page: number; zoom: string; left: number; top: number; seen: number }

const PLACES = 'orrery.pdf.places'
const places = (): Record<string, Place> => {
  try { return JSON.parse(localStorage.getItem(PLACES) ?? '{}') as Record<string, Place> } catch { return {} }
}
function remember(path: string, place: Place): void {
  const kept = Object.entries({ ...places(), [path.toLowerCase()]: place }).sort((a, b) => b[1].seen - a[1].seen).slice(0, 300)
  localStorage.setItem(PLACES, JSON.stringify(Object.fromEntries(kept)))
}

const loadParts = () => import('pdfjs-dist/web/pdf_viewer.mjs')
type Viewer = InstanceType<Awaited<ReturnType<typeof loadParts>>['PDFViewer']>
type Bus = InstanceType<Awaited<ReturnType<typeof loadParts>>['EventBus']>
type Links = InstanceType<Awaited<ReturnType<typeof loadParts>>['PDFLinkService']>

/** One open PDF: its document, its pages on screen, and what the interface needs to know about it. */
export class Book {
  state: BookState = { status: 'loading', wrong: false, problem: '', page: 1, pages: 0, scale: 1, outline: [], find: { query: '', current: 0, total: 0, busy: false } }
  doc: PDFDocumentProxy | null = null
  private listeners = new Set<() => void>()
  private task: PDFDocumentLoadingTask | null = null
  private viewer: Viewer | null = null
  private bus: Bus | null = null
  private links: Links | null = null
  private answer: ((password: string) => void) | null = null
  private saving: ReturnType<typeof setTimeout> | undefined
  private resized: ResizeObserver | null = null
  private closed = false

  constructor(readonly file: FileInfo) {}

  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l) }
  snapshot = (): BookState => this.state
  private set(patch: Partial<BookState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }

  async open(container: HTMLDivElement): Promise<void> {
    try {
      const [task, parts] = await Promise.all([openPdf(this.file.url, this.file.size), loadParts()])
      if (this.closed) return void task.destroy()
      this.task = task
      task.onPassword = (answer: (p: string) => void, reason: number) => {
        this.answer = answer
        this.set({ status: 'locked', wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD })
      }
      const doc = await task.promise
      if (this.closed) return
      this.doc = doc
      const bus = (this.bus = new parts.EventBus())
      const links = (this.links = new parts.PDFLinkService({ eventBus: bus, externalLinkTarget: parts.LinkTarget.BLANK }))
      const findController = new parts.PDFFindController({ eventBus: bus, linkService: links })
      const viewer = (this.viewer = new parts.PDFViewer({
        container, eventBus: bus, linkService: links, findController, removePageBorders: true, imageResourcesPath: imagesUrl, annotationMode: pdfjs.AnnotationMode.ENABLE,
        // Orrery has its own marking tool. Left on, this editor can start on a PDF that has just been closed, and fail.
        annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE
      }))
      links.setViewer(viewer)
      const saved = places()[this.file.path.toLowerCase()]
      bus.on('pagesinit', () => {
        viewer.currentScaleValue = saved?.zoom ?? 'page-width'
        if (saved) viewer.scrollPageIntoView({ pageNumber: Math.min(saved.page, doc.numPages), destArray: [null, { name: 'XYZ' }, saved.left, saved.top, null] })
        this.set({ status: 'ready', page: viewer.currentPageNumber, scale: viewer.currentScale })
      })
      bus.on('pagechanging', (e: { pageNumber: number }) => this.set({ page: e.pageNumber }))
      bus.on('scalechanging', (e: { scale: number }) => this.set({ scale: e.scale }))
      bus.on('updateviewarea', ({ location: at }: { location: { pageNumber: number; left: number; top: number } }) => {
        clearTimeout(this.saving)
        this.saving = setTimeout(() => remember(this.file.path, { page: at.pageNumber, left: at.left, top: at.top, zoom: viewer.currentScaleValue, seen: Date.now() }), 200)
      })
      const count = (e: { matchesCount: { current: number; total: number } }): void => this.set({ find: { ...this.state.find, ...e.matchesCount } })
      bus.on('updatefindmatchescount', count)
      bus.on('updatefindcontrolstate', (e: { state: number; matchesCount: { current: number; total: number } }) => {
        count(e)
        this.set({ find: { ...this.state.find, busy: e.state === 3 } })
      })
      this.set({ pages: doc.numPages })
      viewer.setDocument(doc)
      links.setDocument(doc)
      // "Fit width" has to follow the window.
      this.resized = new ResizeObserver(() => {
        if (Number.isNaN(Number(viewer.currentScaleValue))) viewer.currentScaleValue = String(viewer.currentScaleValue)
        viewer.update()
      })
      this.resized.observe(container)
      const outline = ((await doc.getOutline()) ?? []) as OutlineItem[]
      if (!this.closed) this.set({ outline })
    } catch (e) {
      if (!this.closed) this.set({ status: 'failed', problem: String(e) })
    }
  }

  unlock(password: string): void {
    this.set({ status: 'loading' })
    this.answer?.(password)
  }
  go(page: number): void {
    if (this.viewer && page >= 1 && page <= this.state.pages) this.viewer.currentPageNumber = page
  }
  zoom(to: 'in' | 'out' | 'page-width' | 'page-fit'): void {
    if (!this.viewer) return
    if (to === 'in') this.viewer.increaseScale()
    else if (to === 'out') this.viewer.decreaseScale()
    else this.viewer.currentScaleValue = to
  }
  follow(dest: unknown): void {
    if (dest) void this.links?.goToDestination(dest as string)
  }
  find(query: string, step: 'new' | 'next' | 'back' = 'new'): void {
    this.set({ find: { ...this.state.find, query, ...(query ? {} : { current: 0, total: 0, busy: false }) } })
    if (!query) return void this.bus?.dispatch('findbarclose', { source: this })
    this.bus?.dispatch('find', { source: this, type: step === 'new' ? '' : 'again', query, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: step === 'back', matchDiacritics: false })
  }

  close(): void {
    this.closed = true
    this.resized?.disconnect()
    this.viewer?.setDocument(null as unknown as PDFDocumentProxy)
    void this.task?.destroy()
  }
}
