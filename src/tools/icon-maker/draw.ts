import sharp from 'sharp'
import type { LoadedImage } from '../../worker/images'
import type { IconOptions } from './options'

const clear = { r: 0, g: 0, b: 0, alpha: 0 }
export type Use = 'plain' | 'apple' | 'maskable'

/** The picture ready to be drawn at any size: standard colour, with empty edges gone if asked. */
export async function prepare(image: LoadedImage, trim: boolean): Promise<Buffer> {
  const whole = await image.openPlain().toColourspace('srgb').ensureAlpha().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 1 }).toBuffer()
  // A picture of a single colour has no edge to find, and is kept as it is.
  return trim ? sharp(whole).trim({ threshold: 12 }).png({ compressionLevel: 1 }).toBuffer().catch(() => whole) : whole
}

/** One square icon. Phones cut their own shape, so their versions fill the whole square. */
export async function draw(art: Buffer, size: number, o: IconOptions, use: Use = 'plain'): Promise<Buffer> {
  // Android may cut away everything outside the middle 80 percent.
  const pad = use === 'maskable' ? Math.max(0.1, o.padding) : o.padding
  const inner = Math.max(1, Math.round(size * (1 - pad * 2)))
  let s = sharp(art).resize(inner, inner, { fit: o.fit === 'fill' ? 'cover' : 'contain', background: clear, kernel: 'lanczos3' })
  // Small sizes lose their edges when shrunk this far.
  if (size <= 48) s = s.sharpen({ sigma: 0.5, m1: 0.6, m2: 1.2 })
  const picture = await s.png().toBuffer()
  const back = o.background ?? (use === 'plain' ? null : '#ffffff')
  const at = Math.floor((size - inner) / 2)
  let icon = await sharp({ create: { width: size, height: size, channels: 4, background: back ?? clear } }).composite([{ input: picture, left: at, top: at }]).png().toBuffer()
  if (use === 'plain' && o.round > 0) {
    const r = size * o.round
    icon = await sharp(icon).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`), blend: 'dest-in' }]).png().toBuffer()
  }
  return sharp(icon).png({ compressionLevel: 9, effort: 10 }).toBuffer()
}

/** Builds an .ico file. The 256 size is stored as PNG and the rest as bitmaps, which even old programs can read. */
export async function ico(pictures: { size: number; png: Buffer }[]): Promise<Buffer> {
  const bodies = await Promise.all(pictures.map(async ({ size, png }) => {
    if (size >= 256) return png
    const rgba = await sharp(png).ensureAlpha().raw().toBuffer()
    const maskRow = Math.ceil(size / 32) * 4
    const b = Buffer.alloc(40 + size * size * 4 + maskRow * size)
    b.writeUInt32LE(40, 0)
    b.writeInt32LE(size, 4)
    b.writeInt32LE(size * 2, 8)
    b.writeUInt16LE(1, 12)
    b.writeUInt16LE(32, 14)
    b.writeUInt32LE(size * size * 4 + maskRow * size, 20)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4
      const row = size - 1 - y
      const to = 40 + (row * size + x) * 4
      b[to] = rgba[from + 2]!; b[to + 1] = rgba[from + 1]!; b[to + 2] = rgba[from]!; b[to + 3] = rgba[from + 3]!
      if (rgba[from + 3]! < 128) b[40 + size * size * 4 + row * maskRow + (x >> 3)]! |= 0x80 >> (x & 7)
    }
    return b
  }))
  const head = Buffer.alloc(6 + 16 * bodies.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(bodies.length, 4)
  let at = head.length
  bodies.forEach((body, i) => {
    const e = 6 + i * 16
    head[e] = head[e + 1] = pictures[i]!.size % 256
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(body.length, e + 8)
    head.writeUInt32LE(at, e + 12)
    at += body.length
  })
  return Buffer.concat([head, ...bodies])
}
