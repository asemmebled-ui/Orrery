import { writeFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { loadImage, previewQuery } from '../../worker/images'
import { withReader } from '../../worker/ocr'
import { textOptions } from './options'

const save = (to: string, text: string): Promise<void> => writeFile(to, `\uFEFF${text.replace(/\n/g, '\r\n')}\r\n`)

export default defineBackend({
  options: textOptions,
  queries: {
    preview: previewQuery,
    async read(ctx, input) {
      const { path } = z.object({ path: z.string() }).parse(input)
      const image = await loadImage(ctx, path)
      return { data: await withReader(ctx, (r) => r.read(image.openPlain())) }
    }
  },
  async run(ctx) {
    const found: string[] = []
    let done = 0
    ctx.progress(0, 'Starting the text reader')
    await withReader(ctx, (reader) => ctx.eachFile(async (file, i) => {
      try {
        const text = ctx.options.texts[i]?.trim() || (await reader.read((await loadImage(ctx, file)).openPlain())).text
        if (!text) throw new UserError('No words were found in this picture.', 'It may be too blurred, handwritten, or in a language other than English.')
        if (ctx.options.join) found[i] = ctx.files.length > 1 ? `${basename(file)}\n\n${text}` : text
        else await ctx.output({ from: file, ext: 'txt' }, (temp) => save(temp, text))
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }))
    const first = ctx.files[0]!
    if (ctx.options.join) await ctx.output({ name: `Text from ${basename(first, extname(first))}`, ext: 'txt' }, (temp) => save(temp, found.filter(Boolean).join('\n\n\n')))
  }
})
