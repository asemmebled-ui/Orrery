import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
// The viewer part of pdf.js looks for the library here.
;(globalThis as { pdfjsLib?: typeof pdfjs }).pdfjsLib = pdfjs

const asset = (folder: string): string => new URL(`pdfjs/${folder}/`, document.baseURI).href

/** Reads only the parts of the file that are needed, so large PDFs open at once. */
class LocalFile extends pdfjs.PDFDataRangeTransport {
  private readonly stop = new AbortController()
  constructor(private readonly url: string, size: number, start: Uint8Array) { super(size, start) }
  override requestDataRange(begin: number, end: number): void {
    fetch(this.url, { headers: { range: `bytes=${begin}-${end - 1}` }, signal: this.stop.signal })
      .then(async (r) => this.onDataRange(begin, new Uint8Array(await r.arrayBuffer())))
      .catch(() => { /* closed, or the file went away: pdf.js reports the missing part */ })
  }
  override abort(): void { this.stop.abort() }
}

export async function openPdf(url: string, size: number): Promise<pdfjs.PDFDocumentLoadingTask> {
  const start = await fetch(url, { headers: { range: `bytes=0-${Math.min(size, 65536) - 1}` } })
  if (!start.ok) throw new Error('The file is no longer there.')
  return pdfjs.getDocument({
    range: new LocalFile(url, size, new Uint8Array(await start.arrayBuffer())), disableStream: true, disableAutoFetch: true,
    cMapUrl: asset('cmaps'), standardFontDataUrl: asset('standard_fonts'), wasmUrl: asset('wasm'), useWorkerFetch: false
  })
}

export async function drawPage(page: pdfjs.PDFPageProxy, canvas: HTMLCanvasElement, width: number): Promise<void> {
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: (width * devicePixelRatio) / base.width })
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
}

let running = 0
const waiting: (() => void)[] = []
/** Keeps a long list of files from opening all at once. */
export async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((r) => waiting.push(r))
  running++
  try {
    return await work()
  } finally {
    running--
    waiting.shift()?.()
  }
}

export { pdfjs }
export const imagesUrl = asset('images')
