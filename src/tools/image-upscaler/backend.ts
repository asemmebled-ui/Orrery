import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { MODELS } from '../../shared/models'
import { loadStill, previewQuery, saveImage } from '../../worker/images'
import { ensureModel, modelReady, modelState } from '../../worker/models'
import { enlarge } from '../../worker/upscale'
import { LIMIT, PEEK, upOptions } from './options'

export default defineBackend({
  options: upOptions,
  queries: {
    preview: previewQuery,
    model: async (ctx) => ({ data: await modelState(ctx, 'upscale') }),
    /** Enlarges a small area both ways: plainly, and with the model. */
    async sample(ctx, input) {
      const { path, x, y, times, subject } = upOptions.omit({ format: true }).extend({ path: z.string(), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).parse(input)
      if (!modelReady(ctx, 'upscale')) throw new UserError('The model is not on this PC yet.', 'Fetch it first.')
      const image = await loadStill(ctx, path)
      const [w, h] = [Math.min(PEEK.width, image.width), Math.min(PEEK.height, image.height)]
      const left = Math.round(Math.min(image.width - w, Math.max(0, image.width * x - w / 2)))
      const top = Math.round(Math.min(image.height - h, Math.max(0, image.height * y - h / 2)))
      const area = await image.openPlain().toColourspace('srgb').extract({ left, top, width: w, height: h }).png().toBuffer()
      const [plain, better] = [join(ctx.tempDir, `plain-${randomUUID()}.webp`), join(ctx.tempDir, `better-${randomUUID()}.webp`)]
      const large = await enlarge(ctx, sharp(area), subject, () => {})
      try {
        await Promise.all([
          sharp(area).resize(w * times, h * times, { fit: 'fill', kernel: 'cubic' }).webp({ quality: 95 }).toFile(plain),
          sharp(large).resize(w * times, h * times, { fit: 'fill' }).webp({ quality: 95 }).toFile(better)
        ])
      } finally {
        await rm(large, { force: true })
      }
      return { data: { of: path, width: w * times, height: h * times, full: { width: image.width, height: image.height }, area: { left, top, width: w, height: h } }, files: [plain, better] }
    }
  },
  async run(ctx) {
    const o = ctx.options
    const start = modelReady(ctx, 'upscale') ? 0 : 0.6
    await ensureModel(ctx, MODELS.upscale, (share, note) => ctx.progress(share * start, note))
    const n = ctx.files.length
    if (!n) return
    let done = 0
    const show = (share: number): void => ctx.progress(start + ((1 - start) * (done + share)) / n, n > 1 ? `Picture ${done + 1} of ${n}` : 'Enlarging')
    await ctx.eachFile(async (file) => {
      show(0)
      try {
        const image = await loadStill(ctx, file)
        const [width, height] = [image.width * o.times, image.height * o.times]
        // The model always works at four times, even when half of that is kept.
        if (image.width * image.height * 16 > LIMIT * 4 || width * height > LIMIT) throw new UserError('This picture is already too large to enlarge this much.', o.times === 4 ? 'Try 2x, or make it smaller first.' : 'It has plenty of detail as it is.')
        if (o.format === 'webp' && Math.max(width, height) > 16383) throw new UserError('The result would be too large for WebP.', 'Choose PNG or JPG.')
        const large = await enlarge(ctx, image.openPlain(), o.subject, (p) => show(p * 0.9))
        try {
          ctx.signal.throwIfAborted()
          let s = sharp(large, { limitInputPixels: false })
          if (o.times === 2) s = s.resize(width, height, { fit: 'fill' })
          await ctx.output({ from: file, suffix: `-${o.times}x`, ext: o.format }, (temp) => saveImage(ctx, s, o.format, temp, { quality: 93 }))
        } finally {
          await rm(large, { force: true })
        }
      } finally {
        done++
        ctx.progress(start + ((1 - start) * done) / n)
      }
    })
  }
})
