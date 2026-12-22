import { randomUUID } from 'node:crypto'
import { stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { previewQuery } from '../../worker/images'
import { squeezeOptions } from './options'
import { kindFor, squeeze } from './squeeze'

export default defineBackend({
  options: squeezeOptions,
  queries: {
    preview: previewQuery,
    async sample(ctx, input) {
      const { path, ...o } = squeezeOptions.extend({ path: z.string() }).parse(input)
      const r = await squeeze(ctx, path, o)
      const to = join(ctx.tempDir, `small-${randomUUID()}.${r.kind}`)
      await writeFile(to, r.data)
      return { data: { of: path, width: r.width, height: r.height, quality: r.quality, kind: r.kind, size: r.data.length }, files: [to] }
    }
  },
  async run(ctx) {
    let done = 0
    ctx.progress(0, 'Compressing')
    await ctx.eachFile(async (file) => {
      try {
        const before = (await stat(file)).size
        const kind = kindFor(file, ctx.options.format)
        const r = await squeeze(ctx, file, ctx.options)
        if (kind === ownFormat(extname(file)) && r.data.length >= before) throw new UserError('This picture is already smaller than that.', 'Choose a lower quality or a smaller target, or keep it as it is.')
        await ctx.output({ from: file, suffix: '-compressed', ext: kind }, (temp) => writeFile(temp, r.data))
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
