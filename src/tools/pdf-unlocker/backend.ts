import { defineBackend, UserError } from '../../shared/backend'
import { inspectPdf, inspectQuery, qpdf } from '../../worker/pdf'
import { unlockOptions } from './options'

export default defineBackend({
  options: unlockOptions,
  queries: { inspect: inspectQuery },
  async run(ctx) {
    let done = 0
    ctx.progress(0, 'Unlocking')
    await ctx.eachFile(async (file) => {
      try {
        const s = await inspectPdf(ctx, file, ctx.options.password)
        if (s.state === 'open') throw new UserError('This PDF is not locked.', 'It has no password and no limits, so there is nothing to remove.')
        if (!s.opens) {
          throw ctx.options.password
            ? new UserError('That password does not open this PDF.', 'Check capital letters and spaces, then try again.')
            : new UserError('This PDF needs its password.', 'Type the password, then try again. Orrery does not guess passwords.')
        }
        await ctx.output({ from: file, suffix: '-unlocked' }, async (temp) => void (await qpdf(ctx, ['--decrypt', file, temp], s.key)))
      } finally {
        done++
        ctx.progress(done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
