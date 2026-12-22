import { readFile } from 'node:fs/promises'
import { PDFiumLibrary, type PDFiumDocument } from '@hyzyla/pdfium'
import sharp, { type Sharp } from 'sharp'
import { UserError, type BaseContext } from '../shared/backend'
import { needOpen } from './pdf'

let library: Promise<PDFiumLibrary> | null = null

export interface Drawer {
  pages: number
  /** Draws a page the way a reader would show it. Pages count from 1. */
  draw(page: number, dpi: number): Promise<{ image: Sharp; width: number; height: number }>
  /** The text already in a page. */
  text(page: number): string
}

/** Opens a PDF for drawing, and always closes it again. */
export async function withPdf<T>(ctx: BaseContext, file: string, work: (d: Drawer) => Promise<T>): Promise<T> {
  const { pages } = await needOpen(ctx, file)
  const lib = await (library ??= PDFiumLibrary.init())
  let doc: PDFiumDocument
  try {
    doc = await lib.loadDocument(await readFile(file, { signal: ctx.signal }))
  } catch (e) {
    if (ctx.signal.aborted) throw e
    throw new UserError('This PDF could not be drawn.', 'It may be damaged. Try opening it in the PDF viewer to check.', String(e))
  }
  try {
    return await work({
      pages,
      text: (page) => doc.getPage(page - 1).getText(),
      async draw(page, dpi) {
        const p = doc.getPage(page - 1)
        const size = p.getOriginalSize()
        const scale = dpi / 72
        if (size.originalWidth * size.originalHeight * scale * scale > 250_000_000) throw new UserError(`Page ${page} is too large at ${dpi} DPI.`, 'Choose a lower DPI.')
        const r = await p.render({ scale, renderFormFields: true })
        ctx.signal.throwIfAborted()
        return { image: sharp(r.data, { raw: { width: r.width, height: r.height, channels: 4 }, limitInputPixels: false }).removeAlpha(), width: r.width, height: r.height }
      }
    })
  } finally {
    doc.destroy()
  }
}
