import { crc32 } from 'node:zlib'

export type What = 'all' | 'place'
export const PLACE_WORDS = /gps|location|sublocation|city|country|provincestate|geotag/i
const bad = (): Error => new Error('Unexpected end of the file')

/** A tiny EXIF block that only says which way up the picture goes. */
function turnOnly(orientation: number): Buffer {
  const b = Buffer.from('4d4d002a00000008000101120003000000010000000000000000', 'hex')
  b.writeUInt16BE(orientation, 18)
  return b
}

function orientationOf(tiff: Buffer): number {
  const t = open(tiff)
  if (!t) return 1
  for (let i = 0; i < t.count; i++) { const at = t.first + 2 + i * 12; if (t.u16(at) === 0x0112) { const v = t.u16(at + 8); return v >= 1 && v <= 8 ? v : 1 } }
  return 1
}

function open(tiff: Buffer): { u16(o: number): number; u32(o: number): number; first: number; count: number; put16(v: number, o: number): void } | null {
  const mark = tiff.subarray(0, 4).toString('latin1')
  const little = mark === 'II*\0'
  if ((!little && mark !== 'MM\0*') || tiff.length < 14) return null
  const u16 = (o: number): number => (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o))
  const u32 = (o: number): number => (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o))
  const first = u32(4)
  if (first + 2 > tiff.length) return null
  const count = u16(first)
  return first + 2 + count * 12 > tiff.length ? null : { u16, u32, first, count, put16: (v, o) => void (little ? tiff.writeUInt16LE(v, o) : tiff.writeUInt16BE(v, o)) }
}

const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]

/** Blanks the location part of an EXIF block without moving anything else. */
export function wipePlace(tiff: Buffer): void {
  const t = open(tiff)
  if (!t) return
  for (let i = 0; i < t.count; i++) {
    const at = t.first + 2 + i * 12
    if (t.u16(at) !== 0x8825) continue
    const gps = t.u32(at + 8)
    if (gps + 2 <= tiff.length) {
      const n = t.u16(gps)
      for (let k = 0; k < n && gps + 14 + k * 12 <= tiff.length; k++) {
        const e = gps + 2 + k * 12
        const bytes = (SIZES[t.u16(e + 2)] ?? 0) * t.u32(e + 4)
        if (bytes > 4) { const from = t.u32(e + 8); if (from < tiff.length) tiff.fill(0, from, Math.min(tiff.length, from + bytes)) }
      }
      tiff.fill(0, gps, Math.min(tiff.length, gps + 2 + n * 12 + 4))
    }
    // Close the gap, bringing the pointer to the next block along.
    const end = Math.min(tiff.length, t.first + 2 + t.count * 12 + 4)
    tiff.copyWithin(at, at + 12, end)
    tiff.fill(0, end - 12, end)
    t.put16(t.count - 1, t.first)
    return
  }
}

const EXIF = Buffer.from('Exif\0\0', 'latin1')
const starts = (b: Buffer, text: string): boolean => b.subarray(0, text.length).equals(Buffer.from(text, 'latin1'))
/** City and country fields in the older press format. */
const pressPlace = (b: Buffer): boolean => [0x1a, 0x1b, 0x5a, 0x5c, 0x5f, 0x64, 0x65].some((n) => b.includes(Buffer.from([0x1c, 2, n])))

/** Where the picture proper ends, and how many bytes follow it. Phones hide short videos there. */
export function jpegExtra(b: Buffer): number { return b.length - jpegParts(b).end }

/** Free text notes, which any program can add. */
export const jpegComments = (b: Buffer): string[] => jpegParts(b).parts.filter((p) => p.marker === 0xfe).map((p) => b.subarray(p.from + 4, p.to).toString('utf8').replace(/\0/g, '').trim()).filter(Boolean)

function jpegParts(b: Buffer): { parts: { marker: number; from: number; to: number }[]; end: number } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('Not a JPEG')
  const parts: { marker: number; from: number; to: number }[] = []
  let p = 2
  while (p < b.length) {
    if (b[p] !== 0xff) throw new Error('Broken JPEG')
    while (b[p + 1] === 0xff) p++
    const marker = b[p + 1]!
    if (marker === 0xd9) return { parts, end: p + 2 }
    if (p + 4 > b.length) break
    let to = p + 2 + b.readUInt16BE(p + 2)
    if (marker === 0xda) {
      // Picture data runs until a marker that is neither a stuffed zero nor a restart.
      while (to < b.length - 1 && !(b[to] === 0xff && b[to + 1] !== 0 && b[to + 1] !== 0xff && !(b[to + 1]! >= 0xd0 && b[to + 1]! <= 0xd7))) to++
      if (to >= b.length - 1) { parts.push({ marker, from: p, to: b.length }); return { parts, end: b.length } }
    }
    if (to > b.length) throw bad()
    parts.push({ marker, from: p, to })
    p = to
  }
  return { parts, end: b.length }
}

export function stripJpeg(b: Buffer, what: What): Buffer {
  const { parts, end } = jpegParts(b)
  const out: Buffer[] = [Buffer.from([0xff, 0xd8])]
  let turn = 1
  const kept: Buffer[] = []
  for (const s of parts) {
    let whole = b.subarray(s.from, s.to)
    const body = whole.subarray(4)
    if (s.marker === 0xe0) { if (starts(body, 'JFIF\0')) kept.push(what === 'all' && body.length > 14 ? Buffer.concat([Buffer.from([0xff, 0xe0, 0, 16]), body.subarray(0, 12), Buffer.from([0, 0])]) : whole); continue }
    if (s.marker === 0xe1 && body.subarray(0, 6).equals(EXIF)) {
      if (what === 'all') { turn = orientationOf(body.subarray(6)); continue }
      whole = Buffer.from(whole)
      wipePlace(whole.subarray(10))
      kept.push(whole)
      continue
    }
    // The index of extra pictures points past the end, which is cut off below.
    if (s.marker === 0xe2 && starts(body, 'MPF\0')) continue
    const colour = (s.marker === 0xe2 && starts(body, 'ICC_PROFILE\0')) || (s.marker === 0xee && starts(body, 'Adobe'))
    const note = (s.marker >= 0xe1 && s.marker <= 0xef) || s.marker === 0xfe
    if (note && !colour) {
      if (what === 'all') continue
      if (s.marker === 0xe1 && PLACE_WORDS.test(body.toString('latin1'))) continue
      if (s.marker === 0xed && pressPlace(body)) continue
    }
    kept.push(whole)
  }
  if (turn !== 1) {
    const tiff = turnOnly(turn)
    const head = Buffer.alloc(4)
    head.writeUInt16BE(0xffe1)
    head.writeUInt16BE(2 + 6 + tiff.length, 2)
    const at = kept[0]?.[1] === 0xe0 ? 1 : 0
    kept.splice(at, 0, Buffer.concat([head, EXIF, tiff]))
  }
  out.push(...kept)
  if (b[end - 1] === 0xd9 && b[end - 2] === 0xff) out.push(Buffer.from([0xff, 0xd9]))
  return Buffer.concat(out)
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'bKGD', 'hIST', 'pHYs', 'sPLT', 'acTL', 'fcTL', 'fdAT'])
const chunk = (type: string, data: Buffer): Buffer => {
  const b = Buffer.alloc(12 + data.length)
  b.writeUInt32BE(data.length)
  b.write(type, 4, 'latin1')
  data.copy(b, 8)
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length)
  return b
}

export function stripPng(b: Buffer, what: What): Buffer {
  const out = [b.subarray(0, 8)]
  for (let p = 8; p < b.length;) {
    if (p + 12 > b.length) throw bad()
    const n = b.readUInt32BE(p)
    const type = b.subarray(p + 4, p + 8).toString('latin1')
    const to = p + 12 + n
    if (to > b.length) throw bad()
    const data = b.subarray(p + 8, p + 8 + n)
    if (PNG_KEEP.has(type)) out.push(b.subarray(p, to))
    else if (type === 'eXIf') {
      const tiff = Buffer.from(data)
      if (what === 'place') { wipePlace(tiff); out.push(chunk(type, tiff)) } else if (orientationOf(tiff) !== 1) out.push(chunk(type, turnOnly(orientationOf(tiff))))
    } else if (what === 'place') {
      // Compressed notes cannot be checked by eye here, so the ones that carry whole records go.
      const name = data.subarray(0, 80).toString('latin1').split('\0')[0]!
      if (!/^Raw profile|^XML:com\.adobe\.xmp/i.test(name) || (type === 'iTXt' && !PLACE_WORDS.test(data.toString('latin1')) && data[name.length + 1] === 0)) out.push(b.subarray(p, to))
    }
    p = to
    if (type === 'IEND') break
  }
  return Buffer.concat(out)
}

export function stripWebp(b: Buffer, what: What): Buffer {
  const out: Buffer[] = []
  let flags = -1
  let [exif, xmp] = [false, false]
  const add = (type: string, data: Buffer): void => { const h = Buffer.alloc(8); h.write(type, 'latin1'); h.writeUInt32LE(data.length, 4); out.push(h, data, Buffer.alloc(data.length % 2)) }
  const end = Math.min(b.length, 8 + b.readUInt32LE(4))
  for (let p = 12; p + 8 <= end;) {
    const type = b.subarray(p, p + 4).toString('latin1')
    const n = b.readUInt32LE(p + 4)
    if (p + 8 + n > b.length) throw bad()
    const data = Buffer.from(b.subarray(p + 8, p + 8 + n))
    if (type === 'EXIF') {
      const at = data.subarray(0, 6).equals(EXIF) ? 6 : 0
      const turn = orientationOf(data.subarray(at))
      if (what === 'place') { wipePlace(data.subarray(at)); add(type, data); exif = true } else if (turn !== 1) { add(type, turnOnly(turn)); exif = true }
    } else if (type === 'XMP ') {
      if (what === 'place' && !PLACE_WORDS.test(data.toString('latin1'))) { add(type, data); xmp = true }
    } else {
      if (type === 'VP8X') flags = out.length + 1
      if (['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type) || what === 'place') add(type, data)
    }
    p += 8 + n + (n % 2)
  }
  if (flags >= 0) out[flags]![0] = (out[flags]![0]! & ~0x0c) | (exif ? 0x08 : 0) | (xmp ? 0x04 : 0)
  const body = Buffer.concat(out)
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1')
  head.writeUInt32LE(4 + body.length, 4)
  return Buffer.concat([head, body])
}

/** `found` collects the words of every note that is left out. */
export function stripGif(b: Buffer, what: What, found: string[] = []): Buffer {
  const out: Buffer[] = []
  const table = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  const blocks = (p: number): number => { while (p < b.length && b[p] !== 0) p += b[p]! + 1; if (p >= b.length) throw bad(); return p + 1 }
  let p = 13 + table(b[10]!)
  out.push(b.subarray(0, p))
  while (p < b.length && b[p] !== 0x3b) {
    const from = p
    if (b[p] === 0x2c) p = blocks(p + 10 + table(b[p + 9]!) + 1)
    else if (b[p] === 0x21) {
      const label = b[p + 1]
      p = blocks(p + 2)
      const xmp = label === 0xff && b.subarray(from + 3, from + 14).toString('latin1') === 'XMP DataXMP'
      if (what === 'all' ? label === 0xfe || xmp : xmp && PLACE_WORDS.test(b.subarray(from, p).toString('latin1'))) {
        if (xmp) found.push(b.subarray(from + 14, p).toString('utf8').replace(/>[^>]*$/, '>'))
        else { const text: Buffer[] = []; for (let q = from + 2; b[q]; q += b[q]! + 1) text.push(b.subarray(q + 1, q + 1 + b[q]!)); found.push(Buffer.concat(text).toString('utf8')) }
        continue
      }
    } else throw new Error('Broken GIF')
    out.push(b.subarray(from, p))
  }
  out.push(Buffer.from([0x3b]))
  return Buffer.concat(out)
}

interface Box { type: string; from: number; to: number }
function boxes(b: Buffer, from: number, to: number): Box[] {
  const list: Box[] = []
  for (let p = from; p + 8 <= to;) {
    let n = b.readUInt32BE(p)
    let head = 8
    if (n === 1) { n = Number(b.readBigUInt64BE(p + 8)); head = 16 } else if (n === 0) n = to - p
    if (n < head || p + n > to) throw bad()
    list.push({ type: b.subarray(p + 4, p + 8).toString('latin1'), from: p + head, to: p + n })
    p += n
  }
  return list
}

/** HEIC and AVIF: blanks the notes where they lie, so the picture itself is not touched at all. */
export function stripHeif(source: Buffer, what: What): Buffer {
  const b = Buffer.from(source)
  const meta = boxes(b, 0, b.length).find((x) => x.type === 'meta')
  if (!meta) return b
  const inside = boxes(b, meta.from + 4, meta.to)
  const [iinf, iloc, idat] = ['iinf', 'iloc', 'idat'].map((t) => inside.find((x) => x.type === t))
  if (!iinf || !iloc) return b
  const kinds = new Map<number, string>()
  for (const e of boxes(b, iinf.from + (b[iinf.from] === 0 ? 6 : 8), iinf.to)) {
    const v = b[e.from]!
    if (e.type !== 'infe' || v < 2) continue
    const wide = v === 3 ? 4 : 2
    kinds.set(wide === 4 ? b.readUInt32BE(e.from + 4) : b.readUInt16BE(e.from + 4), b.subarray(e.from + 6 + wide, e.from + 10 + wide).toString('latin1'))
  }
  const version = b[iloc.from]!
  let p = iloc.from + 4
  const read = (n: number): number => { const v = n === 0 ? 0 : n === 8 ? Number(b.readBigUInt64BE(p)) : b.readUIntBE(p, n); p += n; return v }
  const sizes = read(2)
  const [offsetSize, lengthSize, baseSize, indexSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0]
  const count = read(version < 2 ? 2 : 4)
  for (let i = 0; i < count; i++) {
    const id = read(version < 2 ? 2 : 4)
    const inIdat = version ? (read(2) & 15) === 1 : false
    read(2)
    const base = read(baseSize)
    const extents = read(2)
    for (let k = 0; k < extents; k++) {
      read(indexSize)
      const at = base + read(offsetSize) + (inIdat ? (idat?.from ?? 0) : 0)
      const n = read(lengthSize)
      const kind = kinds.get(id)
      if (at + n > b.length || (kind !== 'Exif' && kind !== 'mime')) continue
      const data = b.subarray(at, at + n)
      if (kind === 'mime') { if (what === 'all' || PLACE_WORDS.test(data.toString('latin1'))) data.fill(0x20) } else if (n > 18) {
        if (what === 'place') wipePlace(data.subarray(4 + data.readUInt32BE(0)))
        // Which way up is stored elsewhere in these files, so nothing here is needed.
        else { data.fill(0); Buffer.from('000000004d4d002a000000080000', 'hex').copy(data) }
      }
    }
  }
  return b
}
