import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { compressPdfOptions } from './options'
import { shrinkPdf } from './shrink'

export default defineBackend({
  options: compressPdfOptions,
  queries: {
    /** Really compresses the file on show, so the size on screen is the size you get. */
    async sample(ctx, input) {
      const { path, level } = compressPdfOptions.extend({ path: z.string() }).parse(input)
      const to = join(ctx.tempDir, `small-${randomUUID()}.pdf`)
      const about = await shrinkPdf(ctx, path, level, to, () => {})
      return { data: { ...about, size: (await stat(to)).size }, files: [to] }
    }
  },
  async run(ctx) {
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const before = (await stat(file)).size
      await ctx.output({ from: file, suffix: '-compressed' }, async (temp) => {
        await shrinkPdf(ctx, file, ctx.options.level, temp, (f, note) => ctx.progress((i + f) / total, total > 1 ? `${i + 1} of ${total}. ${note}` : note))
        if ((await stat(temp)).size >= before) throw new UserError('This PDF is already as small as this level can make it.', 'Try a stronger level, or keep the file as it is.')
      })
    })
  }
})
