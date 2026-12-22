import { randomBytes } from 'node:crypto'
import { defineBackend, UserError } from '../../shared/backend'
import { inspectPdf, inspectQuery } from '../../worker/pdf'
import { protectOptions } from './options'

export default defineBackend({
  options: protectOptions,
  queries: { inspect: inspectQuery },
  async run(ctx) {
    const o = ctx.options
    const limits = !o.print || !o.copy || !o.edit
    if (!o.password && !limits) throw new UserError('There is nothing to protect yet.', 'Enter a password, or switch off something readers may do.')
    if (o.password && o.password === o.owner) throw new UserError('The two passwords are the same.', 'Use a different owner password, or leave it empty.')
    let done = 0
    await ctx.eachFile(async (file) => {
      try {
        const s = await inspectPdf(ctx, file)
        if (s.state === 'locked') throw new UserError('This PDF already has a password.', 'Remove it with the Unlocker first, then protect the unlocked copy.')
        await ctx.output({ from: file, suffix: '-protected' }, async (temp) => {
          // Everything goes through standard input, so the password is never in the process list or on disk.
          const args = [
            '--encrypt', `--user-password=${o.password}`, `--owner-password=${o.owner || randomBytes(24).toString('base64url')}`, '--bits=256',
            `--print=${o.print ? 'full' : 'none'}`, `--extract=${o.copy ? 'y' : 'n'}`, `--modify=${o.edit ? 'all' : 'none'}`, '--', file, temp
          ]
          const r = await ctx.spawn('qpdf', ['@-'], { input: args.join('\n') })
          if (r.code !== 0 && r.code !== 3) throw new UserError('This PDF could not be protected.', 'It may be damaged. Try opening it in the PDF viewer to check.', r.stderr)
        })
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
