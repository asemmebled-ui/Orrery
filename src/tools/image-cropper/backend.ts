import { extname } from 'node:path'
import sharp from 'sharp'
import { defineBackend, UserError } from '../../shared/backend'
import { ownFormat, SEE_THROUGH } from '../../shared/images'
import { loadImage, openFor, previewQuery, saveImage } from '../../worker/images'
import { cropOptions } from './crop'
import { bounds, fit, largest, pixels, turned } from '../../shared/crop'

export default defineBackend({
  options: cropOptions,
  queries: { preview: previewQuery },
  async run(ctx) {
    const { edits, circle, ratio } = ctx.options
    if (edits.length !== ctx.files.length) throw new Error('Every picture needs its own edit')
    let done = 0
    ctx.progress(0, 'Cropping')
    await ctx.eachFile(async (file, i) => {
      try {
        const e = edits[i]!
        const image = await loadImage(ctx, file, true)
        const turns = e.mirror || e.flip || e.quarter !== 0 || e.angle !== 0
        if (image.animated && (turns || circle)) throw new UserError('A moving picture can be cropped, but not turned or made round.', 'Reset the turning for this one and use a straight-edged shape.')
        const own = ownFormat(extname(file))
        const format = circle && !SEE_THROUGH.includes(own) ? 'png' : own
        const base = turned(image, e.quarter)
        // Checked again here, so rounding can never ask for pixels outside the picture.
        const crop = e.crop ? fit(base, e.angle, e.crop) : largest(base, e.angle, circle ? 1 : ratio)
        let s = openFor(image, format)
        let box = bounds(base, e.angle)
        if (turns) {
          // One step at a time, because sharp allows a single turn per pass.
          let step = await s.flop(e.mirror).flip(e.flip).png({ compressionLevel: 1 }).toBuffer()
          if (e.quarter) step = await sharp(step).keepIccProfile().rotate(e.quarter * 90).png({ compressionLevel: 1 }).toBuffer()
          if (e.angle) {
            const r = await sharp(step).keepIccProfile().ensureAlpha().rotate(e.angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true })
            step = r.data
            box = r.info
          }
          ctx.signal.throwIfAborted()
          s = sharp(step).keepIccProfile()
        }
        const area = pixels(box, crop)
        s = s.extract(area)
        if (circle) {
          const { width: w, height: h } = area
          const mask = Buffer.from(`<svg width="${w}" height="${h}"><ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="#fff"/></svg>`)
          s = sharp(await s.ensureAlpha().png({ compressionLevel: 1 }).toBuffer()).keepIccProfile().composite([{ input: mask, blend: 'dest-in' }])
        }
        const ext = format === own && !/^\.hei[cf]$/i.test(extname(file)) ? undefined : format
        await ctx.output({ from: file, suffix: circle ? '-circle' : '-cropped', ext }, (temp) => saveImage(ctx, s, format, temp, { quality: 93 }))
      } finally {
        done++
        ctx.progress(done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
