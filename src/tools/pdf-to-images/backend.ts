import { defineBackend, UserError } from '../../shared/backend'
import { expand, parsePages } from '../../shared/pages'
import { withPdf } from '../../worker/render'
import { toImagesOptions } from './options'

export default defineBackend({
  options: toImagesOptions,
  async run(ctx) {
    const o = ctx.options
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => withPdf(ctx, file, async (pdf) => {
      const list = o.pages.trim() ? parsePages(o.pages, pdf.pages) : { ranges: [[1, pdf.pages]] as [number, number][], problem: null }
      if (!list.ranges) throw new UserError(list.problem, 'Write pages like this: 1-3, 5, 8-')
      const pages = [...new Set(expand(list.ranges))]
      const pad = String(pdf.pages).length
      for (const [k, page] of pages.entries()) {
        ctx.signal.throwIfAborted()
        ctx.progress((i + k / pages.length) / total, `Page ${k + 1} of ${pages.length}${total > 1 ? `, PDF ${i + 1} of ${total}` : ''}`)
        const { image } = await pdf.draw(page, o.dpi)
        const sized = image.withMetadata({ density: o.dpi })
        await ctx.output({ from: file, suffix: pdf.pages > 1 ? `-page ${String(page).padStart(pad, '0')}` : '', ext: o.format }, async (temp) =>
          void (await (o.format === 'png' ? sized.png() : sized.jpeg({ quality: o.quality, mozjpeg: true, chromaSubsampling: '4:4:4' })).toFile(temp)))
      }
    }))
  }
})
