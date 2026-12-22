import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, type BaseContext } from '../../shared/backend'
import { ownFormat, SHOWS_DIRECTLY } from '../../shared/images'
import { loadImage, openFor, previewQuery, saveImage } from '../../worker/images'
import { convertOptions, type ConvertOptions } from './options'

async function convert(ctx: BaseContext, file: string, o: ConvertOptions, to: string): Promise<{ width: number; height: number }> {
  // Only GIF and WebP can hold movement. For the others the first picture is used.
  const image = await loadImage(ctx, file, o.format === 'gif' || o.format === 'webp')
  await saveImage(ctx, openFor(image, o.format), o.format, to, o)
  return image
}

export default defineBackend({
  options: convertOptions,
  queries: {
    preview: previewQuery,
    /** Really converts the picture on show, so the size on screen is the size you get. */
    async sample(ctx, input) {
      const { path, ...o } = convertOptions.extend({ path: z.string() }).parse(input)
      const to = join(ctx.tempDir, `sample-${randomUUID()}.${o.format}`)
      const { width, height } = await convert(ctx, path, o, to)
      return { data: { width, height, size: (await stat(to)).size }, files: SHOWS_DIRECTLY.includes(o.format) ? [to] : [] }
    }
  },
  async run(ctx) {
    const { format } = ctx.options
    let done = 0
    ctx.progress(0, 'Converting')
    await ctx.eachFile(async (file) => {
      try {
        const same = ownFormat(extname(file)) === format && !/^\.hei[cf]$/i.test(extname(file))
        await ctx.output({ from: file, suffix: same ? '-converted' : '', ext: format }, async (temp) => void (await convert(ctx, file, ctx.options, temp)))
      } finally {
        done++
        ctx.progress(done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 4)
  }
})
