import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend } from '../../shared/backend'
import { loadImage, previewQuery } from '../../worker/images'
import { draw, ico, prepare, type Use } from './draw'
import { HEAD, iconOptions, webManifest } from './options'

export default defineBackend({
  options: iconOptions,
  queries: {
    preview: previewQuery,
    /** The icon at each true size, drawn exactly as it will be saved. */
    async sample(ctx, input) {
      const { path, ...o } = iconOptions.extend({ path: z.string() }).parse(input)
      const image = await loadImage(ctx, path)
      const art = await prepare(image, o.trim)
      const wanted: [number, Use][] = [[256, 'plain'], [128, 'plain'], [64, 'plain'], [48, 'plain'], [32, 'plain'], [16, 'plain'], [180, 'apple'], [192, 'maskable']]
      const files = await Promise.all(wanted.map(async ([size, use]) => { const to = join(ctx.tempDir, `icon-${randomUUID()}.png`); await writeFile(to, await draw(art, size, o, use)); return to }))
      return { data: { of: path, small: Math.max(image.width, image.height) }, files }
    }
  },
  async run(ctx) {
    const o = ctx.options
    let done = 0
    ctx.progress(0, 'Drawing')
    await ctx.eachFile(async (file) => {
      try {
        const art = await prepare(await loadImage(ctx, file), o.trim)
        const pack = async (sizes: number[]): Promise<Buffer> => ico(await Promise.all([...new Set(sizes)].sort((a, b) => a - b).map(async (size) => ({ size, png: await draw(art, size, o) }))))
        ctx.signal.throwIfAborted()
        if (o.make === 'ico') return void await ctx.output({ from: file, ext: 'ico' }, async (temp) => writeFile(temp, await pack(o.sizes)))
        const folder = await ctx.folder(`${basename(file, extname(file))} favicon`)
        const put = (name: string, ext: string, make: () => Promise<Buffer> | string): Promise<string> => { ctx.signal.throwIfAborted(); return ctx.output({ name, ext, folder }, async (temp) => writeFile(temp, await make())) }
        await put('favicon', 'ico', () => pack([16, 32, 48]))
        await put('favicon-16x16', 'png', () => draw(art, 16, o))
        await put('favicon-32x32', 'png', () => draw(art, 32, o))
        await put('apple-touch-icon', 'png', () => draw(art, 180, o, 'apple'))
        await put('android-chrome-192x192', 'png', () => draw(art, 192, o))
        await put('android-chrome-512x512', 'png', () => draw(art, 512, o))
        await put('maskable-512x512', 'png', () => draw(art, 512, o, 'maskable'))
        await put('site', 'webmanifest', () => webManifest(o))
        await put('paste into your page', 'html', () => HEAD)
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    })
  }
})
