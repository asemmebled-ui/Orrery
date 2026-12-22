import { readFile, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'
import ExifReader from 'exifreader'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { loadImage, previewQuery, saveImage } from '../../worker/images'
import { stripOptions, type Detail, type Details } from './options'
import { jpegComments, jpegExtra, PLACE_WORDS, stripGif, stripHeif, stripJpeg, stripPng, stripWebp, type What } from './strip'

const GROUPS: Record<string, string> = { exif: 'Camera and time', xmp: 'Editing notes', iptc: 'Press details', png: 'Notes', gps: 'Place', makerNotes: 'Camera maker' }
const PLACE = /gps|^(city|sub-?location|province|country|state|location)/i
/** Structure, not information about a person. */
const DULL = /^(_raw|offset|ExifVersion|FlashpixVersion|ComponentsConfiguration|YCbCrPositioning|ColorSpace|PixelXDimension|PixelYDimension|ResolutionUnit|XResolution|YResolution|Orientation|JPEGInterchangeFormat|JPEGInterchangeFormatLength|Compression|Exif IFD Pointer|GPS Info IFD Pointer|Interoperability|ImageWidth|ImageLength|Image Width|Image Height|Bit Depth|Color Type|Filter|Interlace|Padding|PhotometricInterpretation|SamplesPerPixel|BitsPerSample|PlanarConfiguration|RowsPerStrip|Strip|Tile|Predictor|NewSubfileType|SubfileType|ExtraSamples|SampleFormat|Pixel Units|Pixels Per Unit|InteroperabilityIndex|XMPToolkit)/i
const words = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/ Ref$/, ' side').replace(/^\w/, (c) => c.toUpperCase())

const short = (v: string): string => (v.length > 300 ? `${v.slice(0, 300)}…` : v)

type Tags = Record<string, { description?: unknown; value?: unknown }>
function look(bytes: Buffer): Omit<Details, 'of' | 'extra'> {
  let found: Record<string, unknown>
  try {
    found = ExifReader.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer, { expanded: true }) as unknown as Record<string, unknown>
  } catch (e) {
    // The reader gives up on pictures that hold nothing for it to read.
    if (/no exif|invalid image|metadata/i.test(String(e))) return { list: [], where: null }
    throw e
  }
  const list: Detail[] = []
  for (const [key, group] of Object.entries(GROUPS)) {
    if (key === 'gps') continue
    for (const [name, tag] of Object.entries((found[key] ?? {}) as Tags)) {
      if (DULL.test(name) || !tag || typeof tag !== 'object') continue
      const value = String(tag.description ?? tag.value ?? '').replace(/^-?\d+\.\d{7,}$/, (n) => String(Number(Number(n).toFixed(6)))).replace(/\0/g, '').trim()
      if (!value || value === '[object Object]' || (name === 'MakerNote' && key === 'exif')) { if (name === 'MakerNote') list.push({ group, name: 'Maker note', value: 'Private camera data', place: false }); continue }
      const place = PLACE.test(name)
      list.push({ group: place ? 'Place' : group, name: words(name), value: short(value), place })
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let notes: string[] = []
    try { notes = jpegComments(bytes) } catch { /* a broken file is reported when it is cleaned */ }
    for (const n of notes) list.push({ group: 'Notes', name: 'Comment', value: short(n), place: false })
  }
  if (bytes.subarray(0, 4).toString('latin1') === 'GIF8') {
    const notes: string[] = []
    try { stripGif(bytes, 'all', notes) } catch { /* a broken file is reported when it is cleaned */ }
    for (const n of notes) { const packet = n.startsWith('<'); list.push({ group: 'Notes', name: packet ? 'Editing record' : 'Comment', value: short(n), place: packet && PLACE_WORDS.test(n) }) }
  }
  if (found['Thumbnail']) list.push({ group: GROUPS['exif']!, name: 'Thumbnail', value: 'A small hidden copy of the picture', place: false })
  const gps = found['gps'] as { Latitude?: number; Longitude?: number } | undefined
  const where = typeof gps?.Latitude === 'number' && typeof gps.Longitude === 'number' && Number.isFinite(gps.Latitude + gps.Longitude) ? { lat: gps.Latitude, lon: gps.Longitude } : null
  const order = ['Place', ...Object.values(GROUPS)]
  return { list: list.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)), where }
}

const kindOf = (file: string): string => extname(file).slice(1).toLowerCase()
const extraOf = (file: string, bytes: Buffer): number => { try { return /^jpe?g$/.test(kindOf(file)) ? jpegExtra(bytes) : 0 } catch { return 0 } }

/** Cleans without touching the picture data. Null means this kind of file has to be saved afresh. */
function lossless(file: string, bytes: Buffer, what: What): Buffer | null {
  switch (kindOf(file)) {
    case 'jpg': case 'jpeg': return stripJpeg(bytes, what)
    case 'png': return stripPng(bytes, what)
    case 'webp': return stripWebp(bytes, what)
    case 'gif': return stripGif(bytes, what)
    case 'heic': case 'heif': case 'avif': return stripHeif(bytes, what)
    default: return null
  }
}

/** True when cleaning would take something out, even something the reader has no name for. */
function holdsMore(file: string, bytes: Buffer): boolean {
  try { const clean = lossless(file, bytes, 'all'); return clean !== null && !clean.equals(bytes) } catch { return false }
}

async function strip(ctx: BaseContext, file: string, bytes: Buffer, what: What, to: string): Promise<Buffer | null> {
  const clean = lossless(file, bytes, what)
  if (clean) return clean
  const image = await loadImage(ctx, file)
  if (((await image.open().metadata()).pages ?? 1) > 1) throw new UserError('This TIFF holds several pages, which would be lost.', 'Save its pages as separate pictures first.')
  await saveImage(ctx, image.open(), 'tiff', to)
  return null
}

export default defineBackend({
  options: stripOptions,
  queries: {
    preview: previewQuery,
    async look(ctx, input) {
      const { path } = z.object({ path: z.string() }).parse(input)
      await loadImage(ctx, path)
      const bytes = await readFile(path)
      const [seen, extra] = [look(bytes), extraOf(path, bytes)]
      if (!seen.list.length && !extra && holdsMore(path, bytes)) seen.list.push({ group: 'Notes', name: 'Other data', value: 'Something this tool cannot read. Cleaning removes it.', place: false })
      return { data: { of: path, ...seen, extra } satisfies Details }
    }
  },
  async run(ctx) {
    const { what } = ctx.options
    let done = 0
    ctx.progress(0, 'Cleaning')
    await ctx.eachFile(async (file) => {
      try {
        // Checks that it really is a picture before anything is written.
        await loadImage(ctx, file)
        const bytes = await readFile(file)
        const before = look(bytes)
        const extra = extraOf(file, bytes)
        if (what === 'all' ? !before.list.length && !extra && !holdsMore(file, bytes) : !before.where && !before.list.some((d) => d.place) && !extra) throw new UserError(what === 'all' ? 'This picture holds no hidden details.' : 'This picture does not say where it was taken.', 'There is nothing to remove, so no copy was made.')
        await ctx.output({ from: file, suffix: '-clean' }, async (temp) => {
          const clean = await strip(ctx, file, bytes, what, temp).catch((e: unknown) => { if (e instanceof UserError) throw e; throw new UserError('This picture could not be cleaned safely.', 'Its file is built in an unusual way. Use the Converter to make a fresh copy, which leaves these details out.', String(e)) })
          if (clean) await writeFile(temp, clean)
          // Never call a picture clean without looking.
          const after = look(clean ?? await readFile(temp))
          const left = after.list.filter((d) => what === 'all' || d.place)
          if (left.length || after.where) throw new UserError('Some details could not be removed.', 'Use the Converter to make a fresh copy, which leaves these details out.', left.map((d) => `${d.name}: ${d.value}`).join('\n'))
        })
      } finally {
        ctx.progress(++done / ctx.files.length, `${done} of ${ctx.files.length}`)
      }
    }, 3)
  }
})
