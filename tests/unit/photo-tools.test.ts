import { appendFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Backend } from '../../src/shared/backend'
import adjust from '../../src/tools/image-adjust/backend'
import { applyLook, curveTable, LOOKS, PLAIN } from '../../src/tools/image-adjust/look'
import compress from '../../src/tools/image-compressor/backend'
import metadata from '../../src/tools/image-metadata/backend'
import type { Details } from '../../src/tools/image-metadata/options'
import redact from '../../src/tools/image-redact/backend'
import watermark from '../../src/tools/image-watermark/backend'
import { loadImage } from '../../src/worker/images'
import { ask, context, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const HEIC = resolve('tests/fixtures/example.heic')
const pixel = async (file: string, x: number, y: number): Promise<number[]> => [...(await sharp(file).toColourspace('srgb').ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())]
const near = (got: number[], want: number[], by = 6): void => want.forEach((v, i) => expect(Math.abs(got[i]! - v), `${got} is not ${want}`).toBeLessThanOrEqual(by))
const scene = (w: number, h: number): Buffer => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#e8cf9a"/><stop offset="1" stop-color="#25516b"/></linearGradient><filter id="n"><feTurbulence baseFrequency=".5" numOctaves="3"/><feBlend in="SourceGraphic" mode="soft-light"/></filter></defs><rect width="100%" height="100%" fill="url(#g)" filter="url(#n)"/><circle cx="50%" cy="45%" r="20%" fill="#c8452f"/></svg>`)
const EXIF = { IFD0: { Make: 'Lumen', Model: 'Harbour 5', Artist: 'Someone' }, IFD2: { DateTimeOriginal: '2026:05:04 10:11:12' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 31/1 12/1', GPSLongitudeRef: 'W', GPSLongitude: '9/1 3/1 36/1' } }
const XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" photoshop:City="Tübingen"/></rdf:RDF></x:xmpmeta>'

/** Sharp writes no camera details into a TIFF, so this adds them the way a camera does. */
function tagTiff(b: Buffer): Buffer {
  const old = b.readUInt32LE(4)
  const count = b.readUInt16LE(old)
  const extra: Buffer[] = []
  let end = b.length + (b.length % 2)
  const store = (data: Buffer): number => { const at0 = end; const d = data.length % 2 ? Buffer.concat([data, Buffer.alloc(1)]) : data; extra.push(d); end += d.length; return at0 }
  const entry = (tag: number, type: number, n: number, value: number | Buffer): Buffer => { const e = Buffer.alloc(12); e.writeUInt16LE(tag); e.writeUInt16LE(type, 2); e.writeUInt32LE(n, 4); if (typeof value === 'number') e.writeUInt32LE(value, 8); else value.copy(e, 8); return e }
  const text = (tag: number, s: string): Buffer => { const d = Buffer.from(`${s}\0`); return entry(tag, 2, d.length, d.length > 4 ? store(d) : d) }
  const ratio = (tag: number, v: number[]): Buffer => { const d = Buffer.alloc(24); v.forEach((n, i) => { d.writeUInt32LE(n, i * 8); d.writeUInt32LE(1, i * 8 + 4) }); return entry(tag, 5, 3, store(d)) }
  const block = (list: Buffer[]): Buffer => { const n = Buffer.alloc(2); n.writeUInt16LE(list.length); return Buffer.concat([n, ...list.sort((x, y) => x.readUInt16LE() - y.readUInt16LE()), Buffer.alloc(4)]) }
  const gps = store(block([text(1, 'N'), ratio(2, [48, 31, 12]), text(3, 'W'), ratio(4, [9, 3, 36])]))
  const exif = store(block([text(0x9003, '2026:05:04 10:11:12')]))
  const own = Array.from({ length: count }, (_, i) => Buffer.from(b.subarray(old + 2 + i * 12, old + 14 + i * 12)))
  const first = store(block([...own, text(0x010f, 'Lumen'), text(0x013b, 'Someone'), entry(0x8769, 4, 1, exif), entry(0x8825, 4, 1, gps)]))
  const out = Buffer.concat([b, Buffer.alloc(b.length % 2), ...extra])
  out.writeUInt32LE(first, 4)
  return out
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery photos 写真 📷 '))
  const base = await sharp(scene(1200, 800)).png().toBuffer()
  await sharp(base).jpeg({ quality: 97 }).toFile(at('写真 one 🌊.jpg'))
  await sharp(base).toFile(at('plain.png'))
  await sharp({ create: { width: 200, height: 100, channels: 3, background: '#4080c0' } }).png().toFile(at('flat.png'))
  await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 200, b: 0, alpha: 1 } } }).png().toFile(at('logo.png'))
  await sharp([0, 1, 2].map((i) => ({ create: { width: 60, height: 40, channels: 3 as const, background: ['#a02020', '#20a020', '#2020a0'][i]! } })).map((c) => c) as never, { join: { animated: true } } as never).gif({ delay: 100 }).toFile(at('moving.gif'))
  for (const ext of ['jpg', 'png', 'webp', 'avif']) await sharp(await sharp(base).resize(300, 200).png().toBuffer()).withMetadata({ orientation: 6 }).withExifMerge(EXIF).withXmp(XMP).toFormat(ext as 'png').toFile(at(`tagged.${ext}`))
  await writeFile(at('tagged.tiff'), tagTiff(await sharp(base).resize(300, 200).tiff({ compression: 'lzw' }).toBuffer()))
  await writeFile(at('broken.jpg'), 'no')
  await writeFile(at('cut.jpg'), (await readFile(at('写真 one 🌊.jpg'))).subarray(0, 9000))
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('compressor', () => {
  const o = { by: 'quality', quality: 70, target: 100, format: 'same' }
  it('shrinks by quality and keeps the pixels', async () => {
    const before = await hash(at('写真 one 🌊.jpg'))
    const r = await runIn(dir, compress, [at('写真 one 🌊.jpg'), at('plain.png')], o, 'quality')
    expect(r.made.sort()).toEqual(['plain-compressed.png', '写真 one 🌊-compressed.jpg'])
    for (const out of r.outputs) {
      expect((await sharp(out).metadata()).width).toBe(1200)
      const source = out.endsWith('png') ? at('plain.png') : at('写真 one 🌊.jpg')
      expect((await stat(out)).size).toBeLessThan((await stat(source)).size * 0.6)
      near(await pixel(out, 600, 360), await pixel(source, 600, 360), 14)
    }
    expect(await hash(at('写真 one 🌊.jpg'))).toBe(before)
  })
  it('meets a target size in every format, and goes as close as it can', async () => {
    for (const format of ['jpg', 'webp', 'avif']) {
      const { data } = await ask(dir, compress, 'sample', { path: at('写真 one 🌊.jpg'), ...o, by: 'size', target: 60, format }) as unknown as { data: { size: number; width: number; kind: string } }
      expect(data.size, format).toBeLessThanOrEqual(60_000)
      expect(data.size, format).toBeGreaterThan(40_000)
      expect(data.kind).toBe(format)
    }
    const tiny = await runIn(dir, compress, [at('写真 one 🌊.jpg')], { ...o, by: 'size', target: 4 }, 'tiny')
    expect((await stat(tiny.outputs[0]!)).size).toBeLessThanOrEqual(4000)
    expect((await sharp(tiny.outputs[0]!).metadata()).width).toBeLessThan(1200)
  }, 60_000)
  it('keeps movement, and explains what it cannot do', async () => {
    expect((await sharp((await ask(dir, compress, 'sample', { path: at('moving.gif'), ...o, format: 'webp' })).files[0]!, { animated: true }).metadata()).pages).toBe(3)
    const once = await runIn(dir, compress, [at('写真 one 🌊.jpg')], { ...o, quality: 30 }, 'once')
    expect((await runIn(dir, compress, once.outputs, { ...o, quality: 95 }, 'twice')).end).toMatchObject({ message: 'This picture is already smaller than that.' })
    expect((await runIn(dir, compress, [at('broken.jpg')], o, 'no')).end).toMatchObject({ message: 'This picture could not be read.' })
    expect((await runIn(dir, compress, [HEIC], o, 'heic')).made).toEqual(['example-compressed.jpg'])
  })
})

describe('adjust', () => {
  it('has curves that pass through their points and never overshoot', () => {
    const flat = curveTable([[0, 0], [1, 1]])
    expect(Math.max(...flat.map((v, i) => Math.abs(v - i / 255)))).toBeLessThan(1e-6)
    const s = curveTable([[0, 0], [0.25, 0.1], [0.5, 0.5], [0.75, 0.9], [1, 1]])
    expect(s[64]).toBeCloseTo(0.1, 1)
    expect([...s].every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= s[i - 1]! - 1e-6))).toBe(true)
  })
  it('leaves a plain look alone, and does what each control says', () => {
    const at1 = (patch: object, from = [100, 120, 140, 255]): number[] => { const d = Uint8Array.from(from); applyLook(d, 1, 1, { ...PLAIN, ...patch }); return [...d] }
    expect(at1({})).toEqual([100, 120, 140, 255])
    expect(at1({ brightness: 40 })[0]).toBeGreaterThan(110)
    expect(at1({ brightness: -40 })[0]).toBeLessThan(90)
    const grey = at1({ saturation: -100 })
    expect(new Set(grey.slice(0, 3)).size).toBe(1)
    expect(at1({ warmth: 60 })[0]! - at1({ warmth: 60 })[2]!).toBeGreaterThan(-30)
    expect(at1({ contrast: 60 }, [50, 128, 200, 9])[0]).toBeLessThan(45)
    expect(at1({ contrast: 60 }, [50, 128, 200, 9])[3]).toBe(9)
    expect(at1({ curves: { ...PLAIN.curves, red: [[0, 1], [1, 0]] } })[0]).toBeCloseTo(155, -1)
  })
  it('saves exactly what the preview shows, for every look', async () => {
    const source = await sharp(at('plain.png')).ensureAlpha().raw().toBuffer()
    for (const [name, patch] of LOOKS.slice(1)) {
      const look = { ...PLAIN, ...patch }
      const want = Uint8Array.from(source)
      applyLook(want, 1200, 800, look)
      const r = await runIn(dir, adjust, [at('plain.png')], look, `look ${name}`)
      expect(r.made).toEqual(['plain-adjusted.png'])
      expect((await sharp(r.outputs[0]!).ensureAlpha().raw().toBuffer()).equals(Buffer.from(want)), name).toBe(true)
    }
    const all = await runIn(dir, adjust, [HEIC, at('moving.gif'), at('broken.jpg'), at('写真 one 🌊.jpg')], { ...PLAIN, brightness: 20 }, 'batch')
    expect(all.made.sort()).toEqual(['example-adjusted.jpg', '写真 one 🌊-adjusted.jpg'])
    expect(all.sent.filter((m) => m.type === 'warning').map((m) => (m as { message: string }).message)).toEqual(expect.arrayContaining([expect.stringContaining('This picture moves')]))
  }, 60_000)
})

describe('watermark', () => {
  const o = { kind: 'logo', text: '', colour: '#ffffff', shadow: false, logo: '', size: 0.1, opacity: 1, angle: 0, spot: 'southeast', margin: 0.05, repeat: false }
  it('puts a logo in each corner at the right size', async () => {
    for (const [spot, x, y] of [['northwest', 60, 60], ['southeast', 1140, 740], ['centre', 600, 400]] as const) {
      const r = await runIn(dir, watermark, [at('plain.png')], { ...o, logo: at('logo.png'), spot }, spot)
      near(await pixel(r.outputs[0]!, x, y), [0, 200, 0, 255])
      near(await pixel(r.outputs[0]!, 300, 700), await pixel(at('plain.png'), 300, 700), 1)
    }
    const faint = await runIn(dir, watermark, [at('flat.png')], { ...o, logo: at('logo.png'), spot: 'centre', size: 0.3, opacity: 0.5 }, 'faint')
    near(await pixel(faint.outputs[0]!, 100, 50), [32, 164, 96, 255], 3)
  })
  it('writes words in any script, and repeats them', async () => {
    for (const text of ['© Harbour & <Sons>', '港の灯台']) {
      const r = await runIn(dir, watermark, [at('flat.png'), at('写真 one 🌊.jpg')], { ...o, kind: 'text', text, size: 0.8, spot: 'centre' }, `text ${text.length}`)
      expect(r.made).toHaveLength(2)
      const { data } = await sharp(r.outputs.find((f) => f.includes('flat'))!).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      const white = data.filter((_, i) => i % 3 === 0 && data[i]! > 240).length
      expect(white).toBeGreaterThan(200)
    }
    const many = await runIn(dir, watermark, [at('flat.png')], { ...o, logo: at('logo.png'), repeat: true, size: 0.05 }, 'many')
    const { data } = await sharp(many.outputs[0]!).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const green = data.filter((_, i) => i % 3 === 0 && data[i]! < 10 && data[i + 1]! > 180).length
    expect(green).toBeGreaterThan(900)
    expect(green).toBeLessThan(9000)
  })
  it('explains a missing or broken logo', async () => {
    expect((await runIn(dir, watermark, [at('flat.png')], { ...o, logo: null }, 'no')).end).toMatchObject({ message: 'There is no logo yet.' })
    expect((await runIn(dir, watermark, [at('flat.png')], { ...o, logo: at('broken.jpg') }, 'no')).end).toMatchObject({ message: 'The logo could not be read.' })
  })
})

describe('redact', () => {
  const box = { x: 500, y: 260, w: 200, h: 160, style: 'solid', colour: '#101318' }
  it('covers with a solid box, and leaves the rest and the original alone', async () => {
    const before = await hash(at('plain.png'))
    const r = await runIn(dir, redact, [at('plain.png'), at('flat.png')], { covers: [[box], []] }, 'solid')
    expect(r.made).toEqual(['plain-redacted.png'])
    const inside = await sharp(r.outputs[0]!).removeAlpha().extract({ left: 500, top: 260, width: 200, height: 160 }).raw().toBuffer()
    expect(new Set(Array.from({ length: inside.length / 3 }, (_, i) => inside.subarray(i * 3, i * 3 + 3).toString('hex')))).toEqual(new Set(['101318']))
    expect(await pixel(r.outputs[0]!, 499, 300)).toEqual(await pixel(at('plain.png'), 499, 300))
    expect(await hash(at('plain.png'))).toBe(before)
  })
  it('blurs and pixelates so that detail is gone, and handles the edges', async () => {
    await writeFile(at('secret.png'), await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="100%" height="100%" fill="#fff"/><text x="40" y="120" font-size="60" font-family="Segoe UI">4929 1177 3055</text></svg>')).png().toBuffer())
    const spread = async (f: string): Promise<number> => (await sharp(f).extract({ left: 40, top: 70, width: 400, height: 60 }).greyscale().stats()).channels[0]!.stdev
    for (const style of ['blur', 'pixels']) {
      const r = await runIn(dir, redact, [at('secret.png')], { covers: [[{ ...box, x: -20, y: 40, w: 900, h: 120, style }]] }, style)
      expect(r.end.type, style).toBe('done')
      expect(await spread(r.outputs[0]!), style).toBeLessThan((await spread(at('secret.png'))) * 0.45)
    }
  })
  it('leaves hidden copies out, and needs something to cover', async () => {
    const r = await runIn(dir, redact, [at('tagged.jpg')], { covers: [[{ ...box, x: 5, y: 5, w: 20, h: 20 }]] }, 'hidden')
    const meta = await sharp(r.outputs[0]!).metadata()
    expect([meta.exif, meta.xmp]).toEqual([undefined, undefined])
    // The original is stored sideways. The copy is the right way up.
    expect([meta.width, meta.height]).toEqual([200, 300])
    expect((await runIn(dir, redact, [at('plain.png')], { covers: [[]] }, 'no')).end).toMatchObject({ message: 'Nothing is covered yet.' })
  })
})

describe('metadata', () => {
  const look = async (f: string): Promise<Details> => (await ask(dir, metadata, 'look', { path: f })).data
  const shown = async (f: string): Promise<Buffer> => (await loadImage(context(dir), f)).openPlain().toColourspace('srgb').raw().toBuffer()
  it('finds the camera, the time and the place', async () => {
    for (const ext of ['jpg', 'png', 'webp', 'avif', 'tiff']) {
      const d = await look(at(`tagged.${ext}`))
      expect(d.where?.lat, ext).toBeCloseTo(48.52, 4)
      expect(d.where?.lon, ext).toBeCloseTo(-9.06, 4)
      expect(d.list.find((x) => x.name === 'Make')?.value, ext).toBe('Lumen')
      expect(d.list[0]?.group, ext).toBe('Place')
    }
    expect((await look(at('plain.png'))).list).toEqual([])
  })
  it('removes everything without changing a single pixel', async () => {
    for (const ext of ['jpg', 'png', 'webp', 'avif', 'tiff']) {
      const file = at(`tagged.${ext}`)
      const before = await hash(file)
      const r = await runIn(dir, metadata, [file], { what: 'all' }, `clean ${ext}`)
      expect(r.end, ext).toMatchObject({ type: 'done' })
      expect(extname(r.outputs[0]!)).toBe(`.${ext}`)
      const raw = (await readFile(r.outputs[0]!)).toString('latin1')
      for (const word of ['Lumen', 'Someone', '2026:05:04', 'bingen']) expect(raw.includes(word), `${ext} ${word}`).toBe(false)
      expect((await look(r.outputs[0]!)), ext).toMatchObject({ list: [], where: null })
      expect((await shown(r.outputs[0]!)).equals(await shown(file)), `${ext} pixels`).toBe(true)
      expect(await hash(file)).toBe(before)
    }
  }, 60_000)
  it('removes only the place when asked', async () => {
    for (const ext of ['jpg', 'png', 'webp', 'avif']) {
      const r = await runIn(dir, metadata, [at(`tagged.${ext}`)], { what: 'place' }, `place ${ext}`)
      expect(r.end, ext).toMatchObject({ type: 'done' })
      const d = await look(r.outputs[0]!)
      expect([d.where, d.list.some((x) => x.place)], ext).toEqual([null, false])
      expect(d.list.map((x) => x.value), ext).toEqual(expect.arrayContaining(['Lumen', 'Harbour 5', '2026:05:04 10:11:12']))
      expect((await shown(r.outputs[0]!)).equals(await shown(at(`tagged.${ext}`))), `${ext} pixels`).toBe(true)
    }
  })
  it('cuts off a clip hidden behind the photo, and handles HEIC and GIF', async () => {
    await writeFile(at('phone.jpg'), await readFile(at('tagged.jpg')))
    await appendFile(at('phone.jpg'), Buffer.from('MotionPhoto_Data ftypmp42 +48.5200-009.0600/'))
    expect((await look(at('phone.jpg'))).extra).toBe(44)
    const r = await runIn(dir, metadata, [at('phone.jpg')], { what: 'place' }, 'phone')
    expect((await readFile(r.outputs[0]!)).includes('MotionPhoto')).toBe(false)
    const gif = await readFile(at('moving.gif'))
    const note = Buffer.concat([Buffer.from([0x21, 0xfe, 11]), Buffer.from('Hidden note'), Buffer.from([0])])
    const start = 13 + (gif[10]! & 0x80 ? 3 * 2 ** ((gif[10]! & 7) + 1) : 0)
    const xmp = Buffer.concat([Buffer.from([0x21, 0xff, 11]), Buffer.from('XMP DataXMP'), Buffer.from(XMP), Buffer.from([1]), Buffer.from(Array.from({ length: 256 }, (_, i) => 255 - i)), Buffer.from([0])])
    await writeFile(at('noted.gif'), Buffer.concat([gif.subarray(0, start), note, xmp, gif.subarray(start)]))
    expect((await look(at('noted.gif'))).list.map((x) => [x.name, x.place])).toEqual([['Editing record', true], ['Comment', false]].sort((a, b) => Number(b[0] === 'Comment') - Number(a[0] === 'Comment')))
    const g = await runIn(dir, metadata, [at('noted.gif')], { what: 'all' }, 'gif')
    expect(g.end).toMatchObject({ type: 'done' })
    expect((await readFile(g.outputs[0]!)).equals(gif)).toBe(true)
    const heic = await look(HEIC)
    const h = await runIn(dir, metadata, [HEIC], { what: 'all' }, 'heic')
    if (heic.list.length) {
      expect(h.end).toMatchObject({ type: 'done' })
      expect((await shown(h.outputs[0]!)).equals(await shown(HEIC))).toBe(true)
    } else expect(h.end).toMatchObject({ message: 'This picture holds no hidden details.' })
  })
  it('never calls a file clean when it holds something unusual', async () => {
    const plain = await sharp(at('flat.png')).jpeg().toBuffer()
    const part = (marker: number, words: string): Buffer => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(words.length + 2, 2); return Buffer.concat([h, Buffer.from(words)]) }
    for (const [name, marker, words] of [['comment', 0xfe, 'Taken by Someone'], ['odd', 0xeb, 'JP serial 12345']] as const) {
      const file = at(`${name}.jpg`)
      await writeFile(file, Buffer.concat([plain.subarray(0, 2), part(marker, words), plain.subarray(2)]))
      expect((await look(file)).list, name).toMatchObject([{ name: name === 'comment' ? 'Comment' : 'Other data' }])
      const r = await runIn(dir, metadata, [file], { what: 'all' }, name)
      expect(r.end, name).toMatchObject({ type: 'done' })
      expect((await readFile(r.outputs[0]!)).equals(plain), name).toBe(true)
    }
  })
  it('explains broken files and clean files', async () => {
    expect((await runIn(dir, metadata, [at('broken.jpg')], { what: 'all' }, 'no')).end).toMatchObject({ message: 'This picture could not be read.' })
    expect((await runIn(dir, metadata, [at('plain.png')], { what: 'all' }, 'no')).end).toMatchObject({ message: 'This picture holds no hidden details.' })
  })
})

it('stops midway and leaves nothing half written', async () => {
  await sharp(await sharp(scene(1250, 1000)).png().toBuffer()).resize(5000, 4000).jpeg({ quality: 95 }).toFile(at('large.jpg'))
  const cases: [Backend, object][] = [[compress as Backend, { by: 'size', quality: 1, target: 900, format: 'avif' }], [adjust as Backend, { ...PLAIN, sharpen: 90 }]]
  await Promise.all(cases.map(async ([backend, options], i) => {
    const stop = new AbortController()
    setTimeout(() => stop.abort(new Error('Cancelled')), 600)
    const r = await runIn(dir, backend, [at('large.jpg')], options, `stopped ${i}`, stop.signal)
    expect(r.end.type, String(i)).toBe('cancelled')
    expect(r.made).toEqual([])
  }))
}, 60_000)
void tool
