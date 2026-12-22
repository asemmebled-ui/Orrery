import sharp, { type OverlayOptions } from 'sharp'
import { defineBackend, UserError } from '../../shared/backend'
import { loadImage, previewQuery, saveImage, type LoadedImage } from '../../worker/images'
import { arrange, CENTRE, collageOptions, MOST, shown } from './layout'

export default defineBackend({
  options: collageOptions,
  queries: { preview: previewQuery },
  async run(ctx) {
    const o = ctx.options
    if (ctx.files.length < 2) throw new UserError('A collage needs at least two pictures.', 'Add another picture.')
    if (ctx.files.length > MOST) throw new UserError(`A collage can hold ${MOST} pictures.`, 'Take some out, or make two collages.')
    ctx.progress(0, 'Reading the pictures')
    const images: LoadedImage[] = []
    for (const file of ctx.files) {
      ctx.signal.throwIfAborted()
      images.push(await loadImage(ctx, file).catch((e: unknown) => {
        if (!(e instanceof UserError)) throw e
        throw new UserError(`"${file.split(/[\\/]/).at(-1)}" could not be read.`, 'Take it out of the collage and try again.', e.detail)
      }))
    }
    const plan = arrange(images, o)
    const layers: OverlayOptions[] = []
    for (const [i, image] of images.entries()) {
      ctx.signal.throwIfAborted()
      ctx.progress(i / (images.length + 1), `Placing picture ${i + 1} of ${images.length}`)
      const cell = plan.cells[i]!
      const part = shown(image, { width: cell.w, height: cell.h }, o.views[i] ?? CENTRE)
      const left = Math.min(image.width - 1, Math.max(0, Math.round(part.x)))
      const top = Math.min(image.height - 1, Math.max(0, Math.round(part.y)))
      const width = Math.min(image.width - left, Math.max(1, Math.round(part.w)))
      const height = Math.min(image.height - top, Math.max(1, Math.round(part.h)))
      let s = image.openPlain().toColourspace('srgb').extract({ left, top, width, height }).resize(cell.w, cell.h, { fit: 'fill' })
      const r = Math.min(plan.radius, cell.w / 2, cell.h / 2)
      if (r >= 0.5) s = s.ensureAlpha().composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell.w}" height="${cell.h}"><rect width="${cell.w}" height="${cell.h}" rx="${r}" fill="#fff"/></svg>`), blend: 'dest-in' }])
      layers.push({ input: await s.png({ compressionLevel: 1 }).toBuffer(), left: cell.x, top: cell.y })
    }
    ctx.signal.throwIfAborted()
    ctx.progress(images.length / (images.length + 1), 'Saving')
    const sheet = sharp({ create: { width: plan.width, height: plan.height, channels: 4, background: o.background ?? { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers)
    await ctx.output({ from: ctx.files[0]!, suffix: '-collage', ext: o.format }, (temp) => saveImage(ctx, o.background ? sheet.flatten({ background: o.background }) : sheet, o.format, temp, { quality: 92, background: o.background ?? '#ffffff' }))
  }
})
