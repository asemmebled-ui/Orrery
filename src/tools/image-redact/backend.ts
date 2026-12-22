import { randomUUID } from 'node:crypto'
import { extname, join } from 'node:path'
import sharp, { type OverlayOptions, type Sharp } from 'sharp'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { loadStill, previewQuery, saveImage } from '../../worker/images'
import { coverSchema, redactOptions, type Cover } from './options'

/** Covers areas for good: the pixels underneath are not in the result. */
async function cover(ctx: BaseContext, file: string, covers: Cover[]): Promise<{ image: Sharp; width: number; height: number }> {
  const loaded = await loadStill(ctx, file)
  const { width, height } = loaded
  let pixels = await loaded.open().toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer()
  // One at a time, so overlapping areas each cover what the last one left.
  for (const c of covers) {
    ctx.signal.throwIfAborted()
    const left = Math.max(0, Math.floor(c.x))
    const top = Math.max(0, Math.floor(c.y))
    const w = Math.min(width, Math.ceil(c.x + c.w)) - left
    const h = Math.min(height, Math.ceil(c.y + c.h)) - top
    if (w < 1 || h < 1) continue
    const area = (): Sharp => sharp(pixels).extract({ left, top, width: w, height: h })
    let patch: OverlayOptions['input']
    if (c.style === 'solid') patch = { create: { width: w, height: h, channels: 3, background: c.colour } }
    else {
      const block = Math.max(6, Math.round(Math.min(w, h) / 4), Math.round(Math.max(width, height) / 120))
      const [cols, rows] = [Math.max(1, Math.round(w / block)), Math.max(1, Math.round(h / block))]
      const coarse = await area().resize(cols, rows, { fit: 'fill', kernel: 'cubic' }).png().toBuffer()
      // The blur also starts from the coarse version, so fine detail is thrown away and not only spread out.
      patch = c.style === 'pixels' ? await sharp(coarse).resize(w, h, { fit: 'fill', kernel: 'nearest' }).png().toBuffer()
        : await sharp(coarse).resize(w, h, { fit: 'fill', kernel: 'cubic' }).blur(Math.max(1, block / 2)).png().toBuffer()
    }
    pixels = await sharp(pixels).composite([{ input: patch, left, top }]).keepIccProfile().png({ compressionLevel: 1 }).toBuffer()
  }
  return { image: sharp(pixels).keepIccProfile(), width, height }
}

export default defineBackend({
  options: redactOptions,
  queries: {
    preview: previewQuery,
    async sample(ctx, input) {
      const { path, covers } = z.object({ path: z.string(), covers: z.array(coverSchema).max(500) }).parse(input)
      const { image, width, height } = await cover(ctx, path, covers)
      const to = join(ctx.tempDir, `covered-${randomUUID()}.webp`)
      await image.resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toFile(to)
      return { data: { of: path, width, height }, files: [to] }
    }
  },
  async run(ctx) {
    const { covers } = ctx.options
    if (!covers.some((c) => c.length)) throw new UserError('Nothing is covered yet.', 'Drag a box over what you want to hide.')
    const total = covers.filter((c) => c.length).length
    let done = 0
    await ctx.eachFile(async (file, i) => {
      const list = covers[i] ?? []
      if (!list.length) return
      ctx.progress(done / total, `${done + 1} of ${total}`)
      const format = ownFormat(extname(file))
      const { image } = await cover(ctx, file, list)
      await ctx.output({ from: file, suffix: '-redacted', ext: format }, (temp) => saveImage(ctx, image, format, temp, { quality: 92 }))
      ctx.progress(++done / total)
    })
  }
})
