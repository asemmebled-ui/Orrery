import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { degrees, PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Reading } from '../../src/shared/ocr'
import toText from '../../src/tools/image-to-text/backend'
import ocr from '../../src/tools/pdf-ocr/backend'
import { withPdf } from '../../src/worker/render'
import { makePdf } from '../make'
import { ask, context, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const LINES = ['The keeper wrote the log at dawn.', 'Wind north-west, 14 knots, sea calm.', 'Lamp trimmed at 05:40 with fresh oil.', 'Two trawlers passed the point heading home.']
const letter = (bg = '#ffffff', fg = '#111111', size = 40): Promise<Buffer> =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size * 30}" height="${size * 40}"><rect width="100%" height="100%" fill="${bg}"/>${LINES.map((t, i) => `<text x="${size * 3}" y="${size * (5 + i * 2)}" font-size="${size}" font-family="Segoe UI" fill="${fg}">${t}</text>`).join('')}</svg>`)).png().toBuffer()
const read = async (file: string): Promise<Reading> => (await ask(dir, toText, 'read', { path: file })).data
/** The share of words read exactly right. A reader is never perfect: "oil" can come back as "oll". */
const near = (got: string): number => { const [want, have] = [LINES.join(' ').split(' '), new Set(got.split(/\s+/))]; return want.filter((w) => have.has(w)).length / want.length }

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery ocr 灯台 🔦 '))
  const page = await letter()
  await writeFile(at('letter.png'), page)
  await sharp(page).rotate(3, { background: '#ffffff' }).toFile(at('tilted.png'))
  await sharp(page).rotate(180).toFile(at('upside down.png'))
  await sharp(page).rotate(90).jpeg({ quality: 80 }).toFile(at('sideways 横.jpg'))
  await writeFile(at('dark screenshot.png'), await letter('#1e1e1e', '#dddddd', 14))
  await sharp({ create: { width: 600, height: 400, channels: 3, background: '#4f7f9f', noise: { type: 'gaussian', mean: 128, sigma: 20 } } }).png().toFile(at('no words.png'))
  await writeFile(at('broken.png'), 'nothing')
  const doc = await PDFDocument.create()
  for (const [i, name] of ['letter.png', 'tilted.png', 'upside down.png', 'letter.png'].entries()) {
    const im = await doc.embedPng(await readFile(at(name)))
    const p = doc.addPage([im.width * 0.4, im.height * 0.4])
    p.drawImage(im, { x: 0, y: 0, width: im.width * 0.4, height: im.height * 0.4 })
    if (i === 3) p.setRotation(degrees(90))
  }
  await makePdf(at('real.pdf'), 'Typed page', 1)
  const [typed] = await doc.copyPages(await PDFDocument.load(await readFile(at('real.pdf'))), [0])
  doc.addPage(typed)
  await writeFile(at('scan 走査.pdf'), await doc.save())
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('image to text', () => {
  it('reads straight, tilted, turned and small dark pictures', async () => {
    const [straight, tilted, over, side, dark] = await Promise.all(['letter.png', 'tilted.png', 'upside down.png', 'sideways 横.jpg', 'dark screenshot.png'].map((n) => read(at(n))))
    for (const [name, r, least] of [['straight', straight, 0.95], ['tilted', tilted, 0.95], ['over', over, 0.95], ['side', side, 0.95], ['dark', dark, 0.9]] as const) expect(near(r!.text), `${name}: ${r!.text}`).toBeGreaterThanOrEqual(least)
    // Each box must sit on its word in the picture as it was given.
    const word = (r: Reading, text: string) => r.lines.flatMap((l) => l.words).find((w) => w.text === text)!
    const a = word(straight!, 'keeper')
    expect(Math.abs(a.x - 200)).toBeLessThan(15)
    expect(Math.abs(a.y + a.h - 200)).toBeLessThan(6)
    const b = word(over!, 'keeper')
    expect(Math.abs(over!.width - b.x - a.x)).toBeLessThan(8)
    expect(Math.abs(over!.height - b.y - a.y)).toBeLessThan(8)
    const c = word(side!, 'keeper')
    expect(Math.abs(c.y - a.x)).toBeLessThan(8)
    expect(Math.abs(side!.width - c.x - a.y)).toBeLessThan(8)
    expect(word(tilted!, 'keeper').angle).toBeCloseTo(0.0524, 1)
  }, 60_000)
  it('says when there are no words, and saves text files', async () => {
    expect((await read(at('no words.png'))).text).toBe('')
    const before = await hash(at('letter.png'))
    const r = await runIn(dir, toText, [at('letter.png'), at('no words.png'), at('broken.png'), at('sideways 横.jpg')], { join: false, texts: [null, null, null, 'Corrected by hand'] }, 'texts')
    expect(r.end.type).toBe('done')
    expect(r.made.sort()).toEqual(['letter.txt', 'sideways 横.txt'])
    expect((await readFile(join(r.outputDir, 'letter.txt'), 'utf8'))).toMatch(/^\uFEFFThe keeper wrote the log at dawn\.\r\n/)
    expect((await readFile(join(r.outputDir, 'sideways 横.txt'), 'utf8'))).toBe('\uFEFFCorrected by hand\r\n')
    expect(r.sent.filter((m) => m.type === 'warning')).toHaveLength(2)
    const one = await runIn(dir, toText, [at('letter.png'), at('tilted.png')], { join: true }, 'joined')
    expect(one.made).toEqual(['Text from letter.txt'])
    expect(await hash(at('letter.png'))).toBe(before)
    // Pure static is the slowest thing to read: thousands of specks that might be letters.
  }, 120_000)
})

describe('OCR', () => {
  it('makes a scan searchable, with every word in its place', async () => {
    const r = await runIn(dir, ocr, [at('scan 走査.pdf')], { make: 'both', again: false }, 'both')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made.sort()).toEqual(['scan 走査-searchable.pdf', 'scan 走査.txt'])
    const pdf = r.outputs.find((o) => o.endsWith('.pdf'))!
    await tool('qpdf/qpdf', ['--check', pdf])
    const texts = await withPdf(context(dir), pdf, async (d) => Array.from({ length: d.pages }, (_, i) => d.text(i + 1)))
    for (const i of [0, 1, 2, 3]) expect(near(texts[i]!), `page ${i + 1}: ${texts[i]}`).toBeGreaterThanOrEqual(0.95)
    expect(texts[0]!.replace(/\s+/g, ' ')).toContain('The keeper wrote the log at dawn. Wind north-west')
    expect(texts[4]!.match(/Typed page/g)).toHaveLength(1)
    // Looks exactly the same as before.
    const look = (f: string, p: number): Promise<Buffer> => withPdf(context(dir), f, async (d) => (await d.draw(p, 60)).image.toBuffer())
    for (const p of [1, 2, 4]) expect((await look(pdf, p)).equals(await look(at('scan 走査.pdf'), p))).toBe(true)
    // Where the words are, measured with a different PDF reader.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await readFile(pdf)), verbosity: 0 }).promise
    const place = async (n: number): Promise<{ x: number; y: number; w: number; str: string }> => {
      const page = await doc.getPage(n)
      const view = page.getViewport({ scale: 1 })
      const item = (await page.getTextContent()).items.find((i) => 'str' in i && i.str.startsWith('The')) as { str: string; transform: number[]; width: number }
      const [x, y] = view.convertToViewportPoint(item.transform[4]!, item.transform[5]!) as [number, number]
      return { x, y, w: item.width, str: item.str }
    }
    const first = await place(1)
    expect(Math.abs(first.x - 48)).toBeLessThan(3)
    expect(Math.abs(first.y - 80)).toBeLessThan(3)
    // The invisible words are stretched to cover the printed ones.
    const words = (await read(at('letter.png'))).lines[0]!.words.slice(0, first.str.trim().split(/\s+/).length)
    expect(Math.abs(first.w - (words.at(-1)!.x + words.at(-1)!.w - words[0]!.x) * 0.4)).toBeLessThan(4)
    const over = await place(3)
    expect(Math.abs(480 - over.x - first.x)).toBeLessThan(4)
    expect(Math.abs(640 - over.y - first.y)).toBeLessThan(4)
    const turned = await place(4)
    expect(Math.abs(640 - turned.x - first.y)).toBeLessThan(4)
    expect(Math.abs(turned.y - first.x)).toBeLessThan(4)
    await doc.loadingTask.destroy()
  }, 90_000)
  it('leaves searchable files alone, explains empty ones, and stops midway', async () => {
    expect((await runIn(dir, ocr, [at('real.pdf')], { make: 'pdf', again: false }, 'no')).end).toMatchObject({ message: 'This PDF can already be searched.' })
    const blank = await PDFDocument.create()
    blank.addPage([300, 300])
    await writeFile(at('blank.pdf'), await blank.save())
    expect((await runIn(dir, ocr, [at('blank.pdf')], { make: 'pdf', again: false }, 'no')).end).toMatchObject({ message: 'No words were found in this PDF.' })
    const stop = new AbortController()
    const t = Date.now()
    setTimeout(() => stop.abort(new Error('Cancelled')), 700)
    const r = await runIn(dir, ocr, [at('scan 走査.pdf')], { make: 'both', again: true }, 'stopped', stop.signal)
    expect(r.end.type).toBe('cancelled')
    expect(r.made).toEqual([])
    expect(Date.now() - t).toBeLessThan(4000)
  }, 60_000)
})
