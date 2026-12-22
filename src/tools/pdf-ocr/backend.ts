import { writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { concatTransformationMatrix, popGraphicsState, pushGraphicsState, setCharacterSqueeze, setTextRenderingMode, StandardFonts, TextRenderingMode, type PDFDocument, type PDFFont } from 'pdf-lib'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import type { Reading } from '../../shared/ocr'
import { withReader } from '../../worker/ocr'
import { openForEdit, savePdf } from '../../worker/pdf'
import { sheet } from '../../worker/pdfpage'
import { withPdf, type Drawer } from '../../worker/render'
import { ocrOptions } from './options'

const hasText = (text: string): boolean => (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) > 8

/** 300 DPI reads best. Poster-sized pages are drawn more coarsely to stay within memory. */
async function scan(pdf: Drawer, page: number): ReturnType<Drawer['draw']> {
  const small = await pdf.draw(page, 36)
  return pdf.draw(page, Math.min(300, Math.floor((36 * 6500) / Math.max(small.width, small.height))))
}

/** Lays invisible words over the scan, so they can be searched and copied in place. */
function layText(doc: PDFDocument, font: PDFFont, index: number, r: Reading): void {
  const page = doc.getPage(index)
  const s = sheet(doc, page)
  const k = s.width / r.width
  s.draw(() => {
    for (const line of r.lines) for (const w of line.words) {
      const text = [...w.text].map((c) => { try { font.encodeText(c); return c } catch { return '?' } }).join('')
      const size = Math.max(1, line.size * k)
      const [sin, cos] = [Math.sin(w.angle), Math.cos(w.angle)]
      // From the top left corner of the box down to where the letters stand.
      const [x, y] = [(w.x - sin * w.h) * k, s.height - (w.y + cos * w.h) * k]
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(cos, -sin, sin, cos, x, y), setTextRenderingMode(TextRenderingMode.Invisible), setCharacterSqueeze(Math.max(5, (100 * w.w * k) / font.widthOfTextAtSize(text, size))))
      page.drawText(text, { x: 0, y: 0, size, font })
      page.pushOperators(popGraphicsState())
    }
  })
}

export default defineBackend({
  options: ocrOptions,
  queries: {
    /** Reads one page, for the preview. */
    async page(ctx, input) {
      const { path, page } = z.object({ path: z.string(), page: z.number().int().min(1) }).parse(input)
      return withPdf(ctx, path, async (pdf) => {
        const own = pdf.text(page)
        if (hasText(own)) return { data: { own: true, reading: { text: own.replace(/\r/g, '').trim(), sure: 100, lines: [], width: 1, height: 1 } } }
        const { image } = await scan(pdf, page)
        return { data: { own: false, reading: await withReader(ctx, (r) => r.read(image)) } }
      })
    }
  },
  async run(ctx) {
    const { make, again } = ctx.options
    const total = ctx.files.length
    let read = 0
    await ctx.eachFile((file, at) => withPdf(ctx, file, async (pdf) => {
      const texts: string[] = Array.from({ length: pdf.pages }, () => '')
      const readings = new Map<number, Reading>()
      const todo: number[] = []
      for (let p = 1; p <= pdf.pages; p++) {
        const own = pdf.text(p)
        if (!again && hasText(own)) texts[p - 1] = own.replace(/\r/g, '').trim()
        else todo.push(p)
      }
      if (!todo.length && make === 'pdf') throw new UserError('This PDF can already be searched.', 'Every page holds text. Choose a text file to take it out, or tick "Read every page again".')
      ctx.progress(at / total, 'Starting the text reader')
      const count = todo.length
      let done = 0
      const lanes = Math.min(count, Math.max(1, Math.min(4, Math.floor(cpus().length / 3))))
      const queue = [...todo]
      await Promise.all(Array.from({ length: lanes }, () => withReader(ctx, async (reader) => {
        for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
          ctx.signal.throwIfAborted()
          const r = await reader.read((await scan(pdf, p)).image)
          readings.set(p, r)
          texts[p - 1] = r.text
          read += r.text.length
          ctx.progress((at + (++done / count) * 0.95) / total, `Read ${done} of ${count} ${count === 1 ? 'page' : 'pages'}`)
        }
      })))
      if (!texts.some(Boolean)) throw new UserError('No words were found in this PDF.', 'The scan may be too faint, handwritten, or in a language other than English.')
      if (make !== 'text' && [...readings.values()].some((r) => r.lines.length)) {
        const doc = await openForEdit(ctx, file)
        const font = await doc.embedFont(StandardFonts.Helvetica)
        for (const [p, r] of readings) if (r.lines.length) layText(doc, font, p - 1, r)
        await ctx.output({ from: file, suffix: '-searchable' }, (temp) => savePdf(doc, temp))
      }
      if (make !== 'pdf') {
        const text = texts.map((t, i) => (pdf.pages > 1 ? `Page ${i + 1}\n\n${t}` : t)).join('\n\n\n')
        // Notepad and older programs look for the mark at the start.
        await ctx.output({ from: file, ext: 'txt' }, (temp) => writeFile(temp, `\uFEFF${text.replace(/\n/g, '\r\n')}\r\n`))
      }
    }))
    return { read }
  }
})
