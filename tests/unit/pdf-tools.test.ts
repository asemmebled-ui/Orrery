import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { degrees, PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { expand, parsePages, writePages } from '../../src/shared/pages'
import bind from '../../src/tools/images-to-pdf/backend'
import { place } from '../../src/tools/images-to-pdf/options'
import compress from '../../src/tools/pdf-compress/backend'
import organise from '../../src/tools/pdf-organiser/backend'
import protect from '../../src/tools/pdf-protect/backend'
import split from '../../src/tools/pdf-split/backend'
import toImages from '../../src/tools/pdf-to-images/backend'
import stamp from '../../src/tools/pdf-watermark/backend'
import { NO_STAMP } from '../../src/tools/pdf-watermark/options'
import { withPdf } from '../../src/worker/render'
import { makePdf } from '../make'
import { ask, context, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const src = (): string => at('星図 atlas 🔭.pdf')
const texts = (file: string): Promise<string[]> => withPdf(context(dir), file, async (d) => Array.from({ length: d.pages }, (_, i) => d.text(i + 1)))
const pageNumbers = async (file: string): Promise<number[]> => (await texts(file)).map((t) => Number(/Page (\d+)/.exec(t)?.[1] ?? 0))
const pixels = (file: string, page: number, dpi = 72): Promise<{ data: Buffer; width: number; height: number }> =>
  withPdf(context(dir), file, async (d) => { const p = await d.draw(page, dpi); return { data: await p.image.toBuffer(), width: p.width, height: p.height } })
const good = async (file: string): Promise<void> => void (await tool('qpdf/qpdf', ['--check', file]))

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery pdf tools 日本語 📄 '))
  await makePdf(src(), 'Star atlas', 12)
  await makePdf(at('second.pdf'), 'Second', 3)
  await tool('qpdf/qpdf', ['--encrypt', 'tide', 'own', '256', '--', src(), at('locked.pdf')])
  await tool('qpdf/qpdf', ['--encrypt', '', 'own', '256', '--print=none', '--extract=n', '--modify=none', '--', src(), at('limited.pdf')])
  await writeFile(at('broken.pdf'), 'nothing here')
  // A scan: noisy full-page photos, one JPEG and one lossless.
  const doc = await PDFDocument.create()
  const noise = sharp({ create: { width: 1700, height: 2200, channels: 3, background: '#c8b48a', noise: { type: 'gaussian', mean: 128, sigma: 22 } } })
  const jpg = await doc.embedJpg(await noise.clone().jpeg({ quality: 96 }).toBuffer())
  const png = await doc.embedPng(await noise.clone().resize(850).png().toBuffer())
  for (const im of [jpg, png]) doc.addPage([612, 792]).drawImage(im, { x: 0, y: 0, width: 612, height: 792 })
  await writeFile(at('scan.pdf'), await doc.save())
  const turned = await PDFDocument.load(await readFile(at('second.pdf')))
  turned.getPage(0).setRotation(degrees(90))
  turned.getPage(1).setCropBox(60, 100, 300, 400)
  await writeFile(at('turned.pdf'), await turned.save())
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('page lists', () => {
  it('reads what people type', () => {
    expect(parsePages('1-3, 5, 8-', 10).ranges).toEqual([[1, 3], [5, 5], [8, 10]])
    expect(parsePages('-2; 4 6', 10).ranges).toEqual([[1, 2], [4, 4], [6, 6]])
    expect(parsePages('1 - 3', 10).ranges).toEqual([[1, 3]])
    expect(expand([[5, 3]])).toEqual([5, 4, 3])
    expect(parsePages('0-2', 10).problem).toBe('There is no page 0. This PDF has 10.')
    expect(parsePages('two', 10).problem).toBe('"two" is not a page or a range.')
    expect(parsePages(' ', 10).problem).toBe('Choose at least one page.')
    expect(writePages([5, 1, 2, 3, 3])).toBe('1-3, 5')
  })
})

describe('protect', () => {
  const all = { password: '', owner: '', print: true, copy: true, edit: true }
  it('adds a password that is really needed', async () => {
    const before = await hash(src())
    const r = await runIn(dir, protect, [src()], { ...all, password: 'mörk 港 "quoted"' }, 'protect')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['星図 atlas 🔭-protected.pdf'])
    expect((await ask(dir, protect, 'inspect', { path: r.outputs[0]! })).data).toMatchObject({ state: 'locked', opens: false })
    expect((await ask(dir, protect, 'inspect', { path: r.outputs[0]!, password: 'mörk 港 "quoted"' })).data).toMatchObject({ opens: true, pages: 12 })
    expect(await hash(src())).toBe(before)
  })
  it('sets limits, with and without a password', async () => {
    const r = await runIn(dir, protect, [src()], { ...all, print: false, copy: false }, 'limits')
    expect((await ask(dir, protect, 'inspect', { path: r.outputs[0]! })).data).toMatchObject({ state: 'limited', opens: true, limits: ['printing', 'copying text'] })
  })
  it('explains what it cannot do', async () => {
    expect((await runIn(dir, protect, [src()], all, 'no')).end).toMatchObject({ message: 'There is nothing to protect yet.' })
    expect((await runIn(dir, protect, [at('locked.pdf')], { ...all, password: 'a' }, 'no')).end).toMatchObject({ message: 'This PDF already has a password.' })
    expect((await runIn(dir, protect, [src()], { ...all, password: 'a\n--decrypt' }, 'no')).end.type).toBe('failed')
  })
})

describe('split', () => {
  it('takes chosen pages, in the order given, and leaves nothing of the others behind', async () => {
    const r = await runIn(dir, split, [src()], { mode: 'pages', pages: '9, 2-3', each: false }, 'take')
    expect(await pageNumbers(r.outputs[0]!)).toEqual([9, 2, 3])
    expect((await stat(r.outputs[0]!)).size).toBeLessThan((await stat(src())).size)
    await good(r.outputs[0]!)
  })
  it('makes one file for each range, and every few pages', async () => {
    const each = await runIn(dir, split, [src()], { mode: 'pages', pages: '1-3, 12', each: true }, 'each')
    expect(each.made.sort()).toEqual(['星図 atlas 🔭-page 12.pdf', '星図 atlas 🔭-pages 01-03.pdf'])
    const every = await runIn(dir, split, [src()], { mode: 'every', every: 5 }, 'every')
    expect(await Promise.all(every.outputs.map(pageNumbers))).toEqual([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12]])
  })
  it('explains what it cannot do', async () => {
    expect((await runIn(dir, split, [src()], { mode: 'pages', pages: '40', each: false }, 'no')).end).toMatchObject({ message: 'There is no page 40. This PDF has 12.' })
    expect((await runIn(dir, split, [src()], { mode: 'every', every: 12 }, 'no')).end.type).toBe('failed')
  })
})

describe('organiser', () => {
  it('reorders, turns, repeats, drops, inserts and adds empty pages', async () => {
    const p = (file: number | null, page: number, turn = 0) => ({ file, page, turn, width: 300, height: 200 })
    const r = await runIn(dir, organise, [src(), at('second.pdf')], { pages: [p(0, 12), p(1, 2, 90), p(null, 1), p(0, 1), p(0, 2, 180), p(null, 1), p(0, 2)] }, 'organise')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(await pageNumbers(r.outputs[0]!)).toEqual([12, 2, 0, 1, 2, 0, 2])
    expect((await texts(r.outputs[0]!))[1]).toContain('Second')
    const doc = await PDFDocument.load(await readFile(r.outputs[0]!))
    expect(doc.getPages().map((x) => x.getRotation().angle)).toEqual([0, 90, 0, 0, 180, 0, 0])
    expect(doc.getPage(2).getSize()).toEqual({ width: 300, height: 200 })
    await good(r.outputs[0]!)
  })
})

describe('compress', () => {
  it('shrinks scans a lot and keeps them looking the same', async () => {
    const before = (await stat(at('scan.pdf'))).size
    const sizes = []
    for (const level of ['exact', 'balanced', 'small']) {
      const q = await ask(dir, compress, 'sample', { path: at('scan.pdf'), level })
      sizes.push((q.data as { size: number }).size)
      const [a, b] = [await pixels(at('scan.pdf'), 1, 30), await pixels(q.files[0]!, 1, 30)]
      expect(a.data.reduce((n, v, i) => n + Math.abs(v - b.data[i]!), 0) / a.data.length, level).toBeLessThan(6)
    }
    expect(sizes[1]).toBeLessThan(before * 0.4)
    expect(sizes[2]).toBeLessThan(sizes[1]!)
    const r = await runIn(dir, compress, [at('scan.pdf')], { level: 'balanced' }, 'compress')
    expect((await stat(r.outputs[0]!)).size).toBe(sizes[1])
    await good(r.outputs[0]!)
  }, 60_000)
  it('keeps the words, and says when there is nothing to gain', async () => {
    const once = await runIn(dir, compress, [src()], { level: 'balanced' }, 'words')
    expect(once.end.type).toBe('done')
    expect(await texts(once.outputs[0]!)).toEqual(await texts(src()))
    expect((await runIn(dir, compress, [once.outputs[0]!], { level: 'exact' }, 'twice')).end).toMatchObject({ message: 'This PDF is already as small as this level can make it.' })
  })
})

describe('PDF to images', () => {
  it('draws pages at the chosen DPI', async () => {
    const r = await runIn(dir, toImages, [src()], { format: 'png', dpi: 144, quality: 90, pages: '2, 11-' }, 'images')
    expect(r.made).toEqual(['星図 atlas 🔭-page 02.png', '星図 atlas 🔭-page 11.png', '星図 atlas 🔭-page 12.png'])
    const meta = await sharp(r.outputs[0]!).metadata()
    expect(meta).toMatchObject({ width: 840, height: 1190, density: 144 })
    // The drawn blue block is where the page puts it.
    const [red, green, blue] = await sharp(r.outputs[0]!).extract({ left: 160, top: 500, width: 1, height: 1 }).raw().toBuffer()
    for (const [got, want] of [[red, 40], [green, 80], [blue, 115]] as const) expect(Math.abs(got! - want)).toBeLessThan(12)
  })
  it('stops midway and keeps finished pages only', async () => {
    const stop = new AbortController()
    const running = runIn(dir, toImages, [src()], { format: 'png', dpi: 700, quality: 90, pages: '' }, 'stopped', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 400)
    const r = await running
    expect(r.end.type).toBe('cancelled')
    expect(r.made.length).toBeLessThan(12)
    expect(r.made.every((n) => /page \d\d\.png$/.test(n))).toBe(true)
  })
})

describe('images to PDF', () => {
  const o = { paper: 'a4', way: 'auto', margin: 10, name: '' }
  it('places pictures by paper, direction and margin', async () => {
    const wide = place({ width: 2000, height: 1000 }, { ...o, name: '' } as never)
    expect(wide.page[0]).toBeGreaterThan(wide.page[1])
    expect(wide.x).toBeCloseTo((10 / 25.4) * 72)
    await sharp({ create: { width: 800, height: 400, channels: 3, background: '#2060a0' } }).jpeg().toFile(at('港 wide.jpg'))
    await sharp({ create: { width: 300, height: 600, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 0.5 } } }).png().toFile(at('tall.png'))
    await sharp({ create: { width: 400, height: 200, channels: 3, background: '#30a040' } }).withMetadata({ orientation: 6 }).jpeg().toFile(at('phone.jpg'))
    const r = await runIn(dir, bind, [at('港 wide.jpg'), at('tall.png'), at('phone.jpg')], o, 'bind')
    expect(r.made).toEqual(['港 wide and 2 more.pdf'])
    const doc = await PDFDocument.load(await readFile(r.outputs[0]!))
    expect(doc.getPages().map((p) => p.getWidth() > p.getHeight())).toEqual([true, false, false])
    const page = await pixels(r.outputs[0]!, 1)
    const middle = (Math.floor(page.height / 2) * page.width + Math.floor(page.width / 2)) * 3
    expect([...page.data.subarray(middle, middle + 3)].map((v) => Math.round(v / 16))).toEqual([2, 6, 10])
    const fit = await runIn(dir, bind, [at('phone.jpg')], { ...o, paper: 'fit', margin: 0, name: 'One.pdf' }, 'fit')
    expect(fit.made).toEqual(['One.pdf'])
    expect((await PDFDocument.load(await readFile(fit.outputs[0]!))).getPage(0).getSize()).toEqual({ width: 150, height: 300 })
  })
  it('names the picture that cannot be read', async () => {
    await writeFile(at('bad.jpg'), 'no')
    expect((await runIn(dir, bind, [at('港 wide.jpg'), at('bad.jpg')], o, 'no')).end).toMatchObject({ type: 'failed', message: 'bad.jpg could not be read.' })
  })
})

describe('watermark and numbers', () => {
  const numbers = { ...NO_STAMP.numbers, on: true }
  it('numbers pages after a cover, in Japanese or English', async () => {
    const r = await runIn(dir, stamp, [src()], { mark: { ...NO_STAMP.mark, text: '社外秘 draft' }, numbers: { ...numbers, style: 'n-of', skip: 1 } }, 'stamp')
    expect(r.end).toMatchObject({ type: 'done' })
    const t = await texts(r.outputs[0]!)
    expect(t[0]).not.toContain('of 11')
    expect(t[1]).toContain('1 of 11')
    expect(t[11]).toContain('11 of 11')
    expect(t[4]).toContain('社外秘 draft')
    await good(r.outputs[0]!)
  })
  it('lands in the right corner on turned and cropped pages', async () => {
    const ink = async (file: string, page: number): Promise<number[]> => {
      const p = await pixels(file, page)
      const hits: [number, number][] = []
      for (let i = 0; i < p.data.length; i += 3) if (p.data[i]! > 200 && p.data[i + 1]! < 90 && p.data[i + 2]! < 90) hits.push([(i / 3) % p.width / p.width, Math.floor(i / 3 / p.width) / p.height])
      return [hits.length, Math.min(...hits.map((h) => h[0])), Math.min(...hits.map((h) => h[1]))]
    }
    const r = await runIn(dir, stamp, [at('turned.pdf')], { ...NO_STAMP, numbers: { ...numbers, colour: '#ff0000', size: 24, place: 'bottom-right' } }, 'corner')
    for (const page of [1, 2, 3]) {
      const [count, x, y] = await ink(r.outputs[0]!, page)
      expect(count, `page ${page}`).toBeGreaterThan(10)
      expect(x, `page ${page}`).toBeGreaterThan(0.8)
      expect(y, `page ${page}`).toBeGreaterThan(0.8)
    }
  })
  it('says which characters are the problem, and needs something to add', async () => {
    expect((await runIn(dir, stamp, [src()], NO_STAMP, 'no')).end).toMatchObject({ message: 'There is nothing to add yet.' })
    expect((await runIn(dir, stamp, [src()], { ...NO_STAMP, mark: { ...NO_STAMP.mark, text: 'secret 🤫' } }, 'no')).end).toMatchObject({ message: 'Some of these characters cannot be written into a PDF.' })
  })
})

it('every PDF tool explains locked, broken and missing files, and accepts limited ones', async () => {
  const cases = [
    [split, { mode: 'pages', pages: '1', each: false }], [organise, { pages: [{ file: 0, page: 1, turn: 0 }] }], [compress, { level: 'balanced' }],
    [toImages, { format: 'jpg', dpi: 72, quality: 80, pages: '1' }], [stamp, { ...NO_STAMP, numbers: { ...NO_STAMP.numbers, on: true } }]
  ] as const
  for (const [i, [backend, options]] of cases.entries()) {
    expect((await runIn(dir, backend as typeof split, [at('locked.pdf')], options, 'no')).end, String(i)).toMatchObject({ type: 'failed', message: 'This PDF is locked.' })
    expect((await runIn(dir, backend as typeof split, [at('broken.pdf')], options, 'no')).end, String(i)).toMatchObject({ type: 'failed', message: 'This PDF could not be read.' })
    expect((await runIn(dir, backend as typeof split, [at('gone.pdf')], options, 'no')).end, String(i)).toMatchObject({ type: 'failed', message: 'The file is no longer there.' })
    expect((await runIn(dir, backend as typeof split, [at('limited.pdf')], options, `limited${i}`)).end, String(i)).toMatchObject({ type: 'done' })
  }
}, 60_000)
