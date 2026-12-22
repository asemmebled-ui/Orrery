import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import sharp from 'sharp'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { MODELS } from '../../shared/models'
import { cutOut } from '../../worker/cutout'
import { loadStill, previewQuery, saveImage } from '../../worker/images'
import { ensureModel, modelReady, modelsDir, modelState } from '../../worker/models'
import { cutOptions, type CutSample } from './options'

export default defineBackend({
  options: cutOptions,
  queries: {
    preview: previewQuery,
    model: async (ctx) => ({ data: await modelState(ctx, 'cutout') }),
    async sample(ctx, input) {
      const { path } = z.object({ path: z.string() }).parse(input)
      if (!modelReady(ctx, 'cutout')) throw new UserError('The model is not on this PC yet.', 'Fetch it first.')
      const cut = await cutOut(ctx, join(modelsDir(ctx.userBinDir), 'cutout'), path, await loadStill(ctx, path), 1600)
      const to = join(ctx.tempDir, `cut-${randomUUID()}.webp`)
      await sharp(cut.data, { raw: { width: cut.width, height: cut.height, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toFile(to)
      return { data: { of: path, width: cut.width, height: cut.height, box: cut.box } satisfies CutSample, files: [to] }
    }
  },
  async run(ctx) {
    const o = ctx.options
    // Fetching is the long part the first time, so it gets most of the bar.
    const start = modelReady(ctx, 'cutout') ? 0 : 0.8
    const dir = await ensureModel(ctx, MODELS.cutout, (share, note) => ctx.progress(share * start, note))
    let done = 0
    const n = ctx.files.length
    // With no pictures, this job only fetches the model.
    if (!n) return
    await ctx.eachFile(async (file) => {
      ctx.progress(start + ((1 - start) * (done + 0.1)) / n, n > 1 ? `Picture ${done + 1} of ${n}` : 'Finding the subject')
      try {
        const cut = await cutOut(ctx, dir, file, await loadStill(ctx, file))
        if (!cut.box) throw new UserError('No clear subject was found in this picture.', 'It works best when one person, animal or object stands out from what is behind it.')
        let s = sharp(cut.data, { raw: { width: cut.width, height: cut.height, channels: 4 }, limitInputPixels: false })
        if (o.crop) s = s.extract(cut.box)
        if (o.background) s = s.flatten({ background: o.background })
        await ctx.output({ from: file, suffix: '-cutout', ext: o.format }, (temp) => saveImage(ctx, s, o.format, temp, { quality: 93, background: o.background ?? '#ffffff' }))
      } finally {
        ctx.progress(start + ((1 - start) * ++done) / n)
      }
    })
  }
})
