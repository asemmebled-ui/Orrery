import { basename, extname } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { inspectPdf, inspectQuery, qpdf } from '../../worker/pdf'
import { mergeOptions } from './options'

export default defineBackend({
  options: mergeOptions,
  queries: { inspect: inspectQuery },
  async run(ctx) {
    if (ctx.files.length < 2) throw new UserError('Merging needs at least two PDFs.', 'Add another one, then try again.')
    let pages = 0
    for (const [i, file] of ctx.files.entries()) {
      ctx.signal.throwIfAborted()
      ctx.progress((i / ctx.files.length) * 0.3, `Checking ${i + 1} of ${ctx.files.length}`)
      const name = basename(file)
      const s = await inspectPdf(ctx, file).catch((e: unknown) => {
        // One bad file would spoil the result, so say which one and stop.
        if (ctx.signal.aborted || !(e instanceof UserError)) throw e
        throw new UserError(`${name} could not be read.`, 'It may be damaged. Remove it from the list, or replace it.', e.detail)
      })
      if (s.state === 'locked') throw new UserError(`${name} is locked.`, 'Remove its password with the Unlocker first, then merge the unlocked copy.')
      pages += s.pages ?? 0
    }
    const first = basename(ctx.files[0]!, extname(ctx.files[0]!))
    const name = ctx.options.name.trim().replace(/\.pdf$/i, '') || `${first}-merged`
    await ctx.output({ name, ext: 'pdf' }, async (temp) => void (await qpdf(ctx, ['--progress', '--empty', '--pages', ...ctx.files, '--', temp], '', (f) => ctx.progress(0.3 + f * 0.7, `Writing ${pages} pages`))))
    return { pages }
  }
})
