import { randomUUID } from 'node:crypto'
import { extname, join } from 'node:path'
import sharp, { type Sharp } from 'sharp'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { loadImage, loadStill, previewQuery, saveImage } from '../../worker/images'
import { markOptions, type MarkOptions } from './options'

const safe = (t: string): string => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
const clear = { r: 0, g: 0, b: 0, alpha: 0 }

/** The mark alone, on a clear background, `width` pixels wide before it is turned. */
async function drawMark(ctx: BaseContext, o: MarkOptions, width: number): Promise<Buffer> {
  let art: Sharp
  if (o.kind === 'text') {
    const words = o.text.trim()
    if (!words) throw new UserError('There is no watermark yet.', 'Write some words, or choose a logo.')
    // Drawn large and trimmed, then fitted to the width, so any script and any length comes out right.
    const size = Math.min(400, Math.max(60, Math.round((width / Math.max(4, [...words].length)) * 2.2)))
    const [w, h] = [Math.ceil([...words].length * size * 1.15 + size), size * 2]
    const face = `x="${size / 2}" y="${size * 1.3}" font-size="${size}" font-weight="600" font-family="Segoe UI, Yu Gothic UI, Malgun Gothic, Microsoft YaHei, sans-serif"`
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${o.shadow ? `<text ${face} fill="none" stroke="#000000" stroke-opacity="0.55" stroke-width="${size * 0.07}" stroke-linejoin="round">${safe(words)}</text>` : ''}<text ${face} fill="${o.colour}">${safe(words)}</text></svg>`
    art = sharp(await sharp(Buffer.from(svg), { limitInputPixels: false }).png().toBuffer().then((b) => sharp(b).trim({ background: clear, threshold: 1 }).png().toBuffer()).catch((e: unknown) => { throw new UserError('These words could not be drawn.', 'Try different characters.', String(e)) }))
  } else {
    if (!o.logo) throw new UserError('There is no logo yet.', 'Choose a picture to use as the logo.')
    const logo = await loadImage(ctx, o.logo).catch((e: unknown) => { throw e instanceof UserError ? new UserError('The logo could not be read.', 'Choose another picture for it.', e.detail) : e })
    art = logo.openPlain().toColourspace('srgb')
  }
  const sized = await art.ensureAlpha().resize({ width: Math.max(1, Math.round(width)) }).png().toBuffer()
  // Fades the whole mark at once, so the edge does not show through the letters.
  const faded = await sharp(sized).linear([1, 1, 1, o.opacity], [0, 0, 0, 0]).png().toBuffer()
  return o.angle ? sharp(faded).rotate(-o.angle, { background: clear }).png().toBuffer() : faded
}

async function mark(ctx: BaseContext, file: string, o: MarkOptions, most?: number): Promise<{ image: Sharp; width: number; height: number }> {
  const loaded = await loadStill(ctx, file)
  const k = most ? Math.min(1, most / Math.max(loaded.width, loaded.height)) : 1
  const [width, height] = [Math.max(1, Math.round(loaded.width * k)), Math.max(1, Math.round(loaded.height * k))]
  let art = await drawMark(ctx, o, width * o.size)
  let { width: w, height: h } = await sharp(art).metadata()
  const edge = o.repeat ? 0 : Math.round(Math.min(width, height) * o.margin)
  const room = [Math.max(1, width - edge * 2), Math.max(1, height - edge * 2)] as const
  if (!o.repeat && (w > room[0] || h > room[1])) {
    art = await sharp(art).resize({ width: room[0], height: room[1], fit: 'inside' }).png().toBuffer()
    ;({ width: w, height: h } = await sharp(art).metadata())
  }
  let base = loaded.open()
  if (k < 1) base = base.resize(width, height, { fit: 'fill' })
  if (o.repeat) {
    const gap = Math.round(Math.max(w * 0.35, Math.min(width, height) * 0.05))
    const [tw, th] = [w + gap, h + gap]
    // Every other row is moved half a step, like bricks.
    const layers = []
    for (let row = 0, top = -Math.round(h / 2); top < height; row++, top += th) for (let left = row % 2 ? -Math.round(tw / 2) : 0; left < width; left += tw) layers.push({ left, top })
    const sheet = sharp({ create: { width: width + 2 * w, height: height + 2 * h, channels: 4, background: clear } }).composite(layers.map((l) => ({ input: art, left: l.left + w, top: l.top + h })))
    const cut = await sharp(await sheet.png({ compressionLevel: 1 }).toBuffer(), { limitInputPixels: false }).extract({ left: w, top: h, width, height }).png({ compressionLevel: 1 }).toBuffer()
    return { image: base.composite([{ input: cut, left: 0, top: 0 }]), width, height }
  }
  const left = o.spot.endsWith('west') ? edge : o.spot.endsWith('east') ? width - w - edge : Math.round((width - w) / 2)
  const top = o.spot.startsWith('north') ? edge : o.spot.startsWith('south') ? height - h - edge : Math.round((height - h) / 2)
  return { image: base.composite([{ input: art, left, top }]), width, height }
}

export default defineBackend({
  options: markOptions,
  queries: {
    preview: previewQuery,
    async sample(ctx, input) {
      const { path, ...o } = markOptions.extend({ path: z.string() }).parse(input)
      const { image } = await mark(ctx, path, o, 1500)
      const to = join(ctx.tempDir, `marked-${randomUUID()}.webp`)
      await image.webp({ quality: 88 }).toFile(to)
      return { data: { of: path }, files: [to] }
    }
  },
  async run(ctx) {
    let done = 0
    ctx.progress(0, 'Marking')
    await ctx.eachFile(async (file) => {
      try {
        const format = ownFormat(extname(file))
        const { image } = await mark(ctx, file, ctx.options)
        await ctx.output({ from: file, suffix: '-marked', ext: format }, (temp) => saveImage(ctx, image, format, temp, { quality: 93 }))
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
