import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { defineBackend, UserError } from '../../shared/backend'
import { loadImage, previewQuery } from '../../worker/images'
import { savePdf } from '../../worker/pdf'
import { bindOptions, place } from './options'

export default defineBackend({
  options: bindOptions,
  queries: { preview: previewQuery },
  async run(ctx) {
    const doc = await PDFDocument.create()
    const total = ctx.files.length
    for (const [i, file] of ctx.files.entries()) {
      ctx.signal.throwIfAborted()
      ctx.progress((i / total) * 0.95, `Picture ${i + 1} of ${total}`)
      const image = await loadImage(ctx, file).catch((e: unknown) => {
        if (ctx.signal.aborted || !(e instanceof UserError)) throw e
        // A missing page is worse than stopping, so say which picture is at fault.
        throw new UserError(`${basename(file)} could not be read.`, 'Remove it from the list, or replace it.', e.detail)
      })
      const meta = /\.jpe?g$/i.test(file) ? await sharp(file).metadata() : null
      const seeThrough = (await image.open().metadata()).hasAlpha && !(await image.open().stats()).isOpaque
      // An ordinary JPG goes in untouched, so it loses nothing.
      const asIs = meta?.format === 'jpeg' && (meta.orientation ?? 1) === 1 && meta.space === 'srgb' && !meta.isProgressive
      const lossless = /\.(png|bmp|gif|tiff?)$/i.test(file)
      const picture = asIs ? await doc.embedJpg(await readFile(file))
        : seeThrough || lossless ? await doc.embedPng(await image.openPlain().png({ compressionLevel: 6 }).toBuffer())
        : await doc.embedJpg(await image.openPlain().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer())
      const at = place(image, ctx.options)
      doc.addPage(at.page).drawImage(picture, at)
    }
    const first = basename(ctx.files[0]!, extname(ctx.files[0]!))
    const name = ctx.options.name.trim().replace(/\.pdf$/i, '') || (total > 1 ? `${first} and ${total - 1} more` : first)
    ctx.progress(0.97, 'Writing the PDF')
    await ctx.output({ name, ext: 'pdf' }, (temp) => savePdf(doc, temp))
    return { pages: total }
  }
})
