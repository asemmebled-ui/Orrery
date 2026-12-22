import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFDocument, type PDFObject } from 'pdf-lib'
import sharp, { type Sharp } from 'sharp'
import type { BaseContext } from '../../shared/backend'
import { needOpen, openForEdit, qpdf, savePdf } from '../../worker/pdf'
import { LEVELS, type Level } from './options'

const n = PDFName.of

/** Every picture in the document, with the longest side of the largest page it appears on, in inches. */
function pictures(doc: PDFDocument): Map<PDFRef, number> {
  const found = new Map<PDFRef, number>()
  const visit = (resources: PDFObject | undefined, inches: number, seen: Set<PDFObject>): void => {
    if (!(resources instanceof PDFDict) || seen.has(resources)) return
    seen.add(resources)
    const list = doc.context.lookup(resources.get(n('XObject')))
    if (!(list instanceof PDFDict)) return
    for (const [, ref] of list.entries()) {
      const x = doc.context.lookup(ref)
      if (!(x instanceof PDFRawStream) || !(ref instanceof PDFRef)) continue
      if (x.dict.get(n('Subtype')) === n('Image')) found.set(ref, Math.max(found.get(ref) ?? 0, inches))
      else visit(doc.context.lookup(x.dict.get(n('Resources'))), inches, seen)
    }
  }
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize()
    visit(page.node.Resources(), Math.max(width, height) / 72, new Set())
  }
  return found
}

/** Undoes the row filters PNG-style compression uses. */
export function unfilter(data: Buffer, columns: number, colors: number): Buffer {
  const row = columns * colors
  const rows = Math.floor(data.length / (row + 1))
  const out = Buffer.alloc(row * rows)
  for (let y = 0; y < rows; y++) {
    const type = data[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const raw = data[y * (row + 1) + 1 + x]!
      const a = x >= colors ? out[y * row + x - colors]! : 0
      const b = y ? out[(y - 1) * row + x]! : 0
      const c = y && x >= colors ? out[(y - 1) * row + x - colors]! : 0
      const p = a + b - c
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)]
      out[y * row + x] = raw + (type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : type === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)
    }
  }
  return out
}

/** A smaller JPEG version, or null when this kind of picture is best left alone. */
async function smaller(doc: PDFDocument, image: PDFRawStream, inches: number, dpi: number, quality: number): Promise<{ data: Buffer; width: number; height: number } | null> {
  const get = (k: string): PDFObject | undefined => doc.context.lookup(image.dict.get(n(k)))
  const num = (k: string): number => { const v = get(k); return v instanceof PDFNumber ? v.asNumber() : 0 }
  if (get('ImageMask') || get('Decode') || get('Mask') instanceof PDFArray || num('BitsPerComponent') !== 8) return null
  let filter = get('Filter')
  if (filter instanceof PDFArray) filter = filter.size() === 1 ? doc.context.lookup(filter.get(0)) : undefined
  const space = get('ColorSpace')
  let channels = space === n('DeviceRGB') ? 3 : space === n('DeviceGray') ? 1 : 0
  if (space instanceof PDFArray && space.get(0) === n('ICCBased')) {
    const icc = doc.context.lookup(space.get(1))
    channels = icc instanceof PDFRawStream && icc.dict.get(n('N')) instanceof PDFNumber ? (icc.dict.get(n('N')) as PDFNumber).asNumber() : 0
  }
  if (channels !== 1 && channels !== 3) return null
  const [width, height] = [num('Width'), num('Height')]
  if (Math.min(width, height) < 48) return null
  const bytes = Buffer.from(image.getContents())
  let source: Sharp
  const photo = filter === n('DCTDecode')
  if (photo) source = sharp(bytes, { ignoreIcc: true, failOn: 'error' })
  else if (filter === n('FlateDecode')) {
    let raw: Buffer = inflateSync(bytes)
    const parms = get('DecodeParms')
    const p = parms instanceof PDFArray ? doc.context.lookup(parms.get(0)) : parms
    const predictor = p instanceof PDFDict && p.get(n('Predictor')) instanceof PDFNumber ? (p.get(n('Predictor')) as PDFNumber).asNumber() : 1
    if (predictor === 2) return null
    if (predictor >= 10) raw = unfilter(raw, width, channels)
    if (raw.length < width * height * channels) return null
    source = sharp(raw.subarray(0, width * height * channels), { raw: { width, height, channels } })
  } else return null
  const most = Math.round(inches * dpi)
  if (Math.max(width, height) > most * 1.15) source = source.resize({ width: most, height: most, fit: 'inside' })
  const { data, info } = await source.toColourspace(channels === 1 ? 'b-w' : 'srgb').jpeg({ quality, mozjpeg: true, chromaSubsampling: photo ? '4:2:0' : '4:4:4' }).toBuffer({ resolveWithObject: true })
  return info.channels === channels && data.length < bytes.length * 0.9 ? { data, width: info.width, height: info.height } : null
}

export async function shrinkPdf(ctx: BaseContext, file: string, level: Level, to: string, onProgress: (f: number, note: string) => void): Promise<{ pages: number; pictures: number }> {
  const { dpi, quality } = LEVELS[level]
  const { pages } = await needOpen(ctx, file)
  let source = file
  let changed = 0
  const between = join(ctx.tempDir, `shrink-${randomUUID()}.pdf`)
  try {
    if (dpi) {
      const doc = await openForEdit(ctx, file)
      const list = [...pictures(doc)]
      for (const [i, [ref, inches]] of list.entries()) {
        ctx.signal.throwIfAborted()
        onProgress((i / list.length) * 0.8, `Picture ${i + 1} of ${list.length}`)
        const old = doc.context.lookup(ref) as PDFRawStream
        // A picture that cannot be read stays exactly as it was.
        const now = await smaller(doc, old, inches, dpi, quality).catch(() => null)
        if (!now) continue
        const dict = old.dict.clone(doc.context)
        dict.delete(n('DecodeParms'))
        for (const [k, v] of [['Width', now.width], ['Height', now.height], ['Length', now.data.length]] as const) dict.set(n(k), PDFNumber.of(v))
        dict.set(n('Filter'), n('DCTDecode'))
        doc.context.assign(ref, PDFRawStream.of(dict, now.data))
        changed++
      }
      await savePdf(doc, between)
      source = between
    }
    await qpdf(ctx, ['--progress', '--decrypt', '--object-streams=generate', '--recompress-flate', '--compression-level=9', source, to], '', (f) => onProgress(0.8 + f * 0.2, 'Packing'))
  } finally {
    await rm(between, { force: true })
  }
  return { pages, pictures: changed }
}
