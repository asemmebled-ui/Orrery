import { extname } from 'node:path'
import sharp from 'sharp'
import { defineBackend } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { loadStill, previewQuery, saveImage } from '../../worker/images'
import { applyLook, lookSchema } from './look'

export default defineBackend({
  options: lookSchema,
  queries: { preview: previewQuery },
  async run(ctx) {
    let done = 0
    ctx.progress(0, 'Adjusting')
    await ctx.eachFile(async (file) => {
      try {
        const image = await loadStill(ctx, file)
        const { data, info } = await image.openPlain().toColourspace('srgb').ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true })
        ctx.signal.throwIfAborted()
        applyLook(data, info.width, info.height, ctx.options)
        ctx.signal.throwIfAborted()
        const solid = (await image.open().metadata()).hasAlpha !== true
        const made = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 }, limitInputPixels: false })
        const format = ownFormat(extname(file))
        await ctx.output({ from: file, suffix: '-adjusted', ext: format }, (temp) => saveImage(ctx, solid ? made.removeAlpha() : made, format, temp, { quality: 93 }))
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 2)
  }
})
