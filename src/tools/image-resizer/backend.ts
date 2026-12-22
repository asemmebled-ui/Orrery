import { extname } from 'node:path'
import { defineBackend } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { loadImage, openFor, previewQuery, saveImage } from '../../worker/images'
import { resizeOptions, targetSize } from './size'

export default defineBackend({
  options: resizeOptions,
  queries: { preview: previewQuery },
  async run(ctx) {
    let done = 0
    ctx.progress(0, 'Resizing')
    await ctx.eachFile(async (file) => {
      try {
        const image = await loadImage(ctx, file, true)
        const to = targetSize(image, ctx.options)
        const format = ownFormat(extname(file))
        // A name such as photo.jpeg keeps its spelling unless the format itself has to change.
        const ext = /^\.(heic|heif)$/i.test(extname(file)) ? format : undefined
        await ctx.output({ from: file, suffix: `-${to.width}x${to.height}`, ext }, (temp) =>
          saveImage(ctx, openFor(image, format).resize({ ...to, fit: ctx.options.mode === 'exact' && ctx.options.fill === 'crop' ? 'cover' : 'fill' }), format, temp, { quality: 91 }))
      } finally {
        done++
        ctx.progress(done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 4)
  }
})
