import { extname } from 'node:path'
import type { Sharp } from 'sharp'
import { UserError, type BaseContext } from '../../shared/backend'
import { ownFormat } from '../../shared/images'
import { loadImage, type LoadedImage } from '../../worker/images'
import type { SqueezeOptions } from './options'

type Kind = 'jpg' | 'webp' | 'avif' | 'png' | 'gif'
export interface Squeezed { data: Buffer; width: number; height: number; quality: number; kind: Kind }

/** The format a file is squeezed into. TIFF and BMP barely shrink, so they become JPG. */
export function kindFor(file: string, format: SqueezeOptions['format']): Kind {
  if (format !== 'same') return format
  const own = ownFormat(extname(file))
  return own === 'tiff' || own === 'bmp' ? 'jpg' : own
}

function encode(s: Sharp, kind: Kind, q: number): Sharp {
  switch (kind) {
    case 'jpg': return s.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true })
    case 'webp': return s.webp({ quality: q, effort: 5, alphaQuality: Math.max(60, q) })
    case 'avif': return s.avif({ quality: Math.max(1, Math.round(q * 0.72)), effort: 3 })
    // Below 100 a PNG keeps its sharp edges and gives up some of its colours instead.
    case 'png': return q >= 100 ? s.png({ compressionLevel: 9, effort: 10 }) : s.png({ palette: true, quality: q, compressionLevel: 9, effort: 8, dither: 0.9 })
    case 'gif': return s.gif({ colours: Math.max(8, Math.round(2.56 * q)), effort: 8, interFrameMaxError: Math.round((100 - q) / 5), interPaletteMaxError: 6 })
  }
}

async function attempt(image: LoadedImage, kind: Kind, quality: number, scale: number): Promise<Squeezed> {
  const [width, height] = [image.width, image.height].map((v) => Math.max(1, Math.round(v * scale))) as [number, number]
  let s = kind === 'gif' ? image.openPlain() : image.open()
  if (scale < 1) s = s.resize({ width, height, fit: 'fill' })
  return { data: await encode(s, kind, quality).toBuffer(), width, height, quality, kind }
}

const FLOOR = 30

export async function squeeze(ctx: BaseContext, file: string, o: SqueezeOptions): Promise<Squeezed> {
  const kind = kindFor(file, o.format)
  const image = await loadImage(ctx, file, kind === 'gif' || kind === 'webp')
  try {
    if (o.by === 'quality') return await attempt(image, kind, o.quality, 1)
    const limit = o.target * 1000
    let scale = 1
    // Quality goes first. When that is not enough, the picture gets fewer pixels and quality is tried again.
    for (let round = 0; round < 8; round++) {
      ctx.signal.throwIfAborted()
      const low = await attempt(image, kind, FLOOR, scale)
      if (low.data.length <= limit) {
        let best = low
        let [from, to] = [FLOOR + 1, kind === 'png' ? 99 : 95]
        while (from <= to && best.data.length < limit * 0.96) {
          ctx.signal.throwIfAborted()
          const mid = Math.ceil((from + to) / 2)
          const got = await attempt(image, kind, mid, scale)
          if (got.data.length <= limit) { best = got; from = mid + 1 } else to = mid - 1
        }
        return best
      }
      if (Math.min(low.width, low.height) < 24) break
      scale *= Math.min(0.9, Math.sqrt(limit / low.data.length) * 0.94)
    }
  } catch (e) {
    if (ctx.signal.aborted) throw e
    throw new UserError('This picture could not be processed.', 'It may be damaged. Try opening it in Photos to check.', String(e))
  }
  throw new UserError(`This picture cannot be made as small as ${o.target} KB.`, 'Choose a larger target.')
}
