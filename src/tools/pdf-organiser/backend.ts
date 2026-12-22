import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { defineBackend, UserError } from '../../shared/backend'
import { needOpen, qpdf, savePdf } from '../../worker/pdf'
import { organiseOptions } from './options'

export default defineBackend({
  options: organiseOptions,
  async run(ctx) {
    const { pages } = ctx.options
    ctx.progress(null, 'Checking the pages')
    const used = [...new Set(pages.map((p) => p.file).filter((f) => f !== null))]
    const counts = new Map<number, number>()
    for (const i of used) counts.set(i, (await needOpen(ctx, ctx.files[i] ?? '')).pages)
    for (const p of pages) if (p.file !== null && p.page > counts.get(p.file)!) throw new UserError('One of these PDFs has changed since you opened it.', 'Remove it, add it again, and redo your changes.')

    const blanks = pages.filter((p) => p.file === null)
    const blank = join(ctx.tempDir, `blank-${randomUUID()}.pdf`)
    if (blanks.length) {
      const doc = await PDFDocument.create()
      for (const b of blanks) doc.addPage([b.width ?? 595, b.height ?? 842])
      await savePdf(doc, blank)
    }
    // Neighbouring pages from one file go together, which keeps the command short.
    const parts: { file: string; pages: number[] }[] = []
    let nextBlank = 1
    for (const p of pages) {
      const file = p.file === null ? blank : ctx.files[p.file]!
      const page = p.file === null ? nextBlank++ : p.page
      const last = parts.at(-1)
      if (last?.file === file) last.pages.push(page)
      else parts.push({ file, pages: [page] })
    }
    const turns = ([90, 180, 270] as const).flatMap((t) => {
      const list = pages.flatMap((p, i) => (p.turn === t ? [i + 1] : []))
      return list.length ? [`--rotate=+${t}:${list.join(',')}`] : []
    })
    const from = ctx.files[used[0] ?? 0]!
    await ctx.output({ from, suffix: '-organised' }, async (temp) =>
      void (await qpdf(ctx, ['--progress', '--empty', '--pages', ...parts.flatMap((p) => [p.file, p.pages.join(',')]), '--', ...turns, temp], '', (f) => ctx.progress(f, `Writing ${pages.length} pages`))))
  }
})
