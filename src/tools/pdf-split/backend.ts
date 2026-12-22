import { defineBackend, UserError } from '../../shared/backend'
import { parsePages, rangeText } from '../../shared/pages'
import { needOpen, qpdf } from '../../worker/pdf'
import { splitOptions } from './options'

export default defineBackend({
  options: splitOptions,
  async run(ctx) {
    const o = ctx.options
    const file = ctx.files[0]!
    const { pages } = await needOpen(ctx, file)
    let parts: string[]
    if (o.mode === 'every') {
      if (o.every >= pages) throw new UserError(`This PDF only has ${pages} ${pages === 1 ? 'page' : 'pages'}, so there is nothing to split.`, 'Choose a smaller number of pages.')
      parts = Array.from({ length: Math.ceil(pages / o.every) }, (_, i) => rangeText([i * o.every + 1, Math.min(pages, (i + 1) * o.every)]))
    } else {
      const list = parsePages(o.pages, pages)
      if (!list.ranges) throw new UserError(list.problem, 'Write pages like this: 1-3, 5, 8-')
      const ranges = list.ranges.map(rangeText)
      parts = o.each ? ranges : [ranges.join(',')]
    }
    const pad = String(pages).length
    for (const [i, part] of parts.entries()) {
      ctx.signal.throwIfAborted()
      ctx.progress(i / parts.length, `Writing ${i + 1} of ${parts.length}`)
      const label = part.length > 40 ? 'selection' : part.replace(/\d+/g, (n) => (parts.length > 1 ? n.padStart(pad, '0') : n))
      // Starting from an empty file means pages left out are really gone, not only hidden.
      await ctx.output({ from: file, suffix: `-${/^\d+$/.test(part) ? 'page' : 'pages'} ${label}` }, async (temp) => void (await qpdf(ctx, ['--empty', '--pages', file, part, '--', temp])))
    }
  }
})
