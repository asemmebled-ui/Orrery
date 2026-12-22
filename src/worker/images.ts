import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import sharp, { type Sharp } from 'sharp'
import { z } from 'zod'
import { UserError, type BaseContext, type QueryAnswer } from '../shared/backend'
import { SEE_THROUGH, type ImageFormat } from '../shared/images'

// Windows keeps cached files locked, which would stop people moving their own pictures.
sharp.cache(false)

export interface LoadedImage {
  /** A fresh pipeline each time, already turned the right way up. */
  open(): Sharp
  /** The same, but converted to standard colour, for formats that cannot carry a profile. */
  openPlain(): Sharp
  width: number
  height: number
  animated: boolean
}

const unreadable = (e: unknown): UserError =>
  new UserError('This picture could not be read.', 'It may be damaged, or its extension may not match what is inside.', String(e))

/** Opens any picture Orrery supports, including the two formats sharp cannot read alone. */
export async function loadImage(ctx: BaseContext, file: string, animated = false): Promise<LoadedImage> {
  const ext = extname(file).toLowerCase()
  let input: string | Buffer = file
  if (ext === '.heic' || ext === '.heif') input = await decodeHeic(file)
  else if (ext === '.bmp') input = await decodeBmp(ctx, file)
  const moving = animated && (ext === '.gif' || ext === '.webp')
  const options = { animated: moving, failOn: 'error', limitInputPixels: 400_000_000 } as const
  // Read once here so a missing file keeps its own, clearer error.
  if (typeof input === 'string') await readFile(input, { flag: 'r', signal: ctx.signal }).then((b) => { if (!b.length) throw unreadable('Empty file') })
  try {
    const meta = await sharp(input, options).metadata()
    return {
      // Print colours are always converted: their profile would be wrong for the converted picture.
      open: () => (meta.space === 'cmyk' ? sharp(input, options).autoOrient() : sharp(input, options).autoOrient().keepIccProfile()),
      openPlain: () => sharp(input, options).autoOrient(),
      width: meta.autoOrient.width,
      height: meta.pageHeight ?? meta.autoOrient.height,
      animated: (meta.pages ?? 1) > 1 && moving
    }
  } catch (e) {
    throw unreadable(e)
  }
}

async function decodeBmp(ctx: BaseContext, file: string): Promise<Buffer> {
  await readFile(file, { signal: ctx.signal })
  const png = join(ctx.tempDir, `bmp-${randomUUID()}.png`)
  // Without pattern_type a "%" in the name would be read as a frame number.
  const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-f', 'image2', '-pattern_type', 'none', '-i', file, '-frames:v', '1', '-update', '1', '-y', png])
  if (r.code !== 0) throw unreadable(r.stderr)
  return readFile(png)
}

interface HeifImage { get_width(): number; get_height(): number; is_primary(): boolean; display(target: { data: Uint8ClampedArray; width: number; height: number }, done: (r: { data: Uint8ClampedArray } | null) => void): void; free(): void }
let heif: { HeifDecoder: new () => { decode(b: Buffer): HeifImage[] } } | null = null

async function decodeHeic(file: string): Promise<Buffer> {
  const bytes = await readFile(file)
  heif ??= createRequire(import.meta.url)('libheif-js/wasm-bundle') as NonNullable<typeof heif>
  let images: HeifImage[] = []
  try {
    images = new heif.HeifDecoder().decode(bytes)
    const image = images.find((i) => i.is_primary()) ?? images[0]
    if (!image) throw new Error('No picture inside')
    const width = image.get_width()
    const height = image.get_height()
    const pixels = await new Promise<Uint8ClampedArray>((resolve, reject) =>
      image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (r) => (r ? resolve(r.data) : reject(new Error('Could not decode the picture')))))
    const png = await sharp(Buffer.from(pixels.buffer), { raw: { width, height, channels: 4 } }).png({ compressionLevel: 1 }).toBuffer()
    // iPhone photos use wide colour. Without their profile the colours would come out dull.
    const profile = await sharp(bytes).metadata().then((m) => m.icc, () => undefined)
    return profile ? withProfile(png, profile) : png
  } catch (e) {
    throw unreadable(e)
  } finally {
    for (const i of images) i.free()
  }
}

/** Adds a colour profile chunk straight after the PNG header. */
export function withProfile(png: Buffer, icc: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from('iCCPicc\0\0', 'latin1'), deflateSync(icc)])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length - 4)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([png.subarray(0, 33), size, body, check, png.subarray(33)])
}

/** Opens a picture ready to be written as this format. */
export const openFor = (image: LoadedImage, format: ImageFormat): Sharp => (format === 'gif' || format === 'bmp' ? image.openPlain() : image.open())

export interface EncodeOptions { quality?: number; /** Used where the format has no transparency. Pass it here: a `flatten` done before is replaced by this one. */ background?: string }

/** Writes a picture in any supported format. */
export async function saveImage(ctx: BaseContext, image: Sharp, format: ImageFormat, to: string, { quality = 90, background = '#ffffff' }: EncodeOptions = {}): Promise<void> {
  const s = SEE_THROUGH.includes(format) ? image : image.flatten({ background })
  try {
    switch (format) {
      case 'png': return void (await s.png().toFile(to))
      case 'jpg': return void (await s.jpeg({ quality, mozjpeg: true }).toFile(to))
      case 'webp': return void (await s.webp({ quality }).toFile(to))
      // AVIF looks as good as JPG at a much lower number, so shift the scale to match what people expect.
      case 'avif': return void (await s.avif({ quality: Math.max(1, Math.round(quality * 0.72)) }).toFile(to))
      case 'gif': return void (await s.gif().toFile(to))
      case 'tiff': return void (await s.tiff({ compression: 'lzw', predictor: 'horizontal' }).toFile(to))
      case 'bmp': {
        const png = join(ctx.tempDir, `out-${randomUUID()}.png`)
        await s.removeAlpha().toColourspace('srgb').png({ compressionLevel: 1 }).toFile(png)
        const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-i', png, '-pix_fmt', 'bgr24', '-f', 'image2', '-c:v', 'bmp', '-frames:v', '1', '-update', '1', '-y', to])
        if (r.code !== 0) throw new Error(r.stderr)
      }
    }
  } catch (e) {
    if (ctx.signal.aborted || /unable to open|ENOSPC|EACCES|EPERM/i.test(String(e))) throw e
    if (/too large|exceeds|dimension/i.test(String(e))) throw new UserError(`This picture is too large for ${format.toUpperCase()}.`, 'Make it smaller first, or choose PNG.', String(e))
    throw new UserError('This picture could not be processed.', 'It may be damaged. Try opening it in Photos to check.', String(e))
  }
}

/** A version the interface can show, for formats Chromium cannot. */
export async function previewQuery(ctx: BaseContext, input: unknown): Promise<QueryAnswer> {
  const { path } = z.object({ path: z.string() }).parse(input)
  const image = await loadImage(ctx, path)
  const to = join(ctx.tempDir, `preview-${randomUUID()}.webp`)
  try {
    await image.open().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(to)
  } catch (e) {
    throw unreadable(e)
  }
  return { data: { width: image.width, height: image.height }, files: [to] }
}

/** Opens a picture that must hold still. Tools that would keep only the first frame of an animation use this. */
export async function loadStill(ctx: BaseContext, file: string): Promise<LoadedImage> {
  if ((await loadImage(ctx, file, true)).animated) throw new UserError('This picture moves, and this tool only handles still pictures.', 'Take a still from it first. The Converter can save the first frame as PNG.')
  return loadImage(ctx, file)
}
