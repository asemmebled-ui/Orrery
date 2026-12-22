import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { degrees, rgb, type Color, type PDFDocument } from 'pdf-lib'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { needOpen, openForEdit, qpdf, savePdf } from '../../worker/pdf'
import { fontFor, sheet } from '../../worker/pdfpage'
import { numberText, stampOptions, type StampOptions } from './options'

const paint = (hex: string): Color => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]))

/** Draws on every page. `first` and `total` place these pages within the whole document. */
async function stamp(ctx: BaseContext, doc: PDFDocument, o: StampOptions, first: number, total: number, onPage?: (done: number) => void): Promise<void> {
  const words = o.mark.text.trim()
  const font = words ? await fontFor(doc, words) : null
  const digits = o.numbers.on ? await fontFor(doc, 'Page of – 0123456789') : null
  for (const [i, page] of doc.getPages().entries()) {
    ctx.signal.throwIfAborted()
    const s = sheet(doc, page)
    if (font) {
      const turn = (o.mark.angle * Math.PI) / 180
      const unit = font.widthOfTextAtSize(words, 1)
      // The room along this angle, so long text at any slant stays on the page.
      const room = Math.min(s.width / Math.max(Math.abs(Math.cos(turn)), 1e-6), s.height / Math.max(Math.abs(Math.sin(turn)), 1e-6))
      const size = Math.min((room * o.mark.size * (o.mark.repeat ? 0.4 : 1)) / unit, s.height * 0.6)
      const [w, h] = [unit * size, size * 0.7]
      const put = (cx: number, cy: number): void => page.drawText(words, {
        x: cx - (Math.cos(turn) * w) / 2 + (Math.sin(turn) * h) / 2, y: cy - (Math.sin(turn) * w) / 2 - (Math.cos(turn) * h) / 2,
        size, font, color: paint(o.mark.colour), opacity: o.mark.opacity, rotate: degrees(o.mark.angle)
      })
      s.draw(() => {
        if (!o.mark.repeat) return put(s.width / 2, s.height / 2)
        const [dx, dy] = [w + size * 1.6, Math.max(size * 3.4, 26)]
        const reach = Math.hypot(s.width, s.height) / 2 + w
        for (let row = -Math.ceil(reach / dy); row * dy <= reach; row++) {
          for (let col = -Math.ceil(reach / dx); col * dx <= reach + dx; col++) {
            const [u, v] = [(col + (row % 2 ? 0.5 : 0)) * dx, row * dy]
            const [cx, cy] = [s.width / 2 + u * Math.cos(turn) - v * Math.sin(turn), s.height / 2 + u * Math.sin(turn) + v * Math.cos(turn)]
            if (cx > -w && cx < s.width + w && cy > -w && cy < s.height + w) put(cx, cy)
          }
        }
      })
    }
    const index = first + i
    if (digits && index > o.numbers.skip) {
      const n = o.numbers.start + index - o.numbers.skip - 1
      const text = numberText(o.numbers.style, n, o.numbers.start + total - o.numbers.skip - 1)
      const { size, place } = o.numbers
      const edge = Math.max(18, Math.min(36, s.width * 0.06))
      const w = digits.widthOfTextAtSize(text, size)
      s.draw(() => page.drawText(text, {
        x: place.endsWith('left') ? edge : place.endsWith('right') ? s.width - edge - w : (s.width - w) / 2,
        y: place.startsWith('top') ? s.height - edge - size * 0.7 : edge, size, font: digits, color: paint(o.numbers.colour)
      }))
    }
    onPage?.(i + 1)
    // Lets a cancel request through on long documents.
    if (i % 20 === 19) await new Promise((r) => setImmediate(r))
  }
}

export default defineBackend({
  options: stampOptions,
  queries: {
    /** One finished page, made exactly as the real file will be. */
    async page(ctx, input) {
      const { path, page, ...o } = stampOptions.extend({ path: z.string(), page: z.number().int().min(1) }).parse(input)
      const { pages } = await needOpen(ctx, path)
      const one = join(ctx.tempDir, `page-${randomUUID()}.pdf`)
      await qpdf(ctx, ['--empty', '--pages', path, String(page), '--', one])
      const doc = await openForEdit(ctx, one)
      await stamp(ctx, doc, o, page, pages)
      const to = join(ctx.tempDir, `stamped-${randomUUID()}.pdf`)
      await savePdf(doc, to)
      return { files: [to] }
    }
  },
  async run(ctx) {
    const o = ctx.options
    if (!o.mark.text.trim() && !o.numbers.on) throw new UserError('There is nothing to add yet.', 'Write a watermark, or switch on page numbers.')
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      ctx.progress(i / total, 'Opening')
      const doc = await openForEdit(ctx, file)
      const pages = doc.getPageCount()
      await stamp(ctx, doc, o, 1, pages, (done) => ctx.progress((i + (done / pages) * 0.9) / total, `Page ${done} of ${pages}`))
      await ctx.output({ from: file, suffix: o.mark.text.trim() ? '-watermarked' : '-numbered' }, (temp) => savePdf(doc, temp))
    })
  }
})
