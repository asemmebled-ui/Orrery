import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp, { type Sharp } from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import converter from '../../src/tools/image-converter/backend'
import cropper from '../../src/tools/image-cropper/backend'
import { NO_EDIT } from '../../src/tools/image-cropper/crop'
import { bounds, fit, inside, largest, pull, type Crop, type Handle } from '../../src/shared/crop'
import resizer from '../../src/tools/image-resizer/backend'
import { ask, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
/** Red top left, green top right, blue bottom left, yellow bottom right. */
const quarters = (width: number, height: number): Sharp => {
  const part = (color: string, x: number, y: number): string => `<rect x="${(x * width) / 2}" y="${(y * height) / 2}" width="${width / 2}" height="${height / 2}" fill="${color}"/>`
  return sharp(Buffer.from(`<svg width="${width}" height="${height}">${part('#f00', 0, 0)}${part('#0f0', 1, 0)}${part('#00f', 0, 1)}${part('#ff0', 1, 1)}</svg>`))
}
const name = ([r, g, b, a = 255]: number[]): string => (a < 40 ? 'clear' : `${r! > 128 ? 'R' : ''}${g! > 128 ? 'G' : ''}${b! > 128 ? 'B' : ''}` || 'black')
/** The colours near the four corners: top left, top right, bottom left, bottom right. */
async function corners(path: string, inset = 0.12): Promise<string[]> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const pick = (x: number, y: number): string => {
    const i = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 4
    return name([...data.subarray(i, i + 4)])
  }
  return [pick(inset, inset), pick(1 - inset, inset), pick(inset, 1 - inset), pick(1 - inset, 1 - inset)]
}
const crop = (file: string, edit: object, out: string, more: object = {}) => runIn(dir, cropper, [file], { edits: [{ ...NO_EDIT, ...edit }], circle: false, ratio: null, ...more }, out)

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery images 日本語 📷 '))
  await Promise.all([
    quarters(400, 200).png().toFile(at('四色 🎨.png')), quarters(400, 200).flatten().jpeg({ quality: 95 }).toFile(at('four.jpg')),
    sharp({ create: { width: 60, height: 40, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0 } } }).png().toFile(at('clear.png')),
    copyFile('tests/fixtures/example.heic', at('iPhone 写真.HEIC')), writeFile(at('text.heic'), 'not a picture'), writeFile(at('text.bmp'), 'not a picture')
  ])
  await writeFile(at('cut.heic'), (await readFile('tests/fixtures/example.heic')).subarray(0, 90_000))
  await tool('ffmpeg/ffmpeg', ['-v', 'error', '-i', at('四色 🎨.png'), '-pix_fmt', 'bgr24', '-y', at('plain.bmp')])
  // ffmpeg would read %d as a counter, which is the trap this name is here to test.
  await copyFile(at('plain.bmp'), at('old 100%d.bmp'))
  const frames = await Promise.all(['#f00', '#0f0', '#00f'].map((background) => sharp({ create: { width: 80, height: 40, channels: 3, background } }).png().toBuffer()))
  await sharp(frames, { join: { animated: true } }).gif().toFile(at('moving.gif'))
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('crop geometry', () => {
  const base = { width: 400, height: 200 }
  it('never leaves the picture, whatever is dragged', () => {
    const handles: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
    let seed = 7
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 4000; i++) {
      const angle = random() * 90 - 45
      const ratio = random() > 0.5 ? 0.3 + random() * 3 : null
      let c: Crop = largest(base, angle, ratio)
      for (let j = 0; j < 4; j++) {
        const [dx, dy] = [random() * 600 - 300, random() * 600 - 300]
        c = j % 2 ? fit(base, angle, { ...c, cx: c.cx + dx, cy: c.cy + dy }) : pull(base, angle, c, handles[Math.floor(random() * 8)]!, dx, dy, ratio)
        expect(inside(base, angle, c)).toBe(true)
        if (ratio) expect(c.w / c.h).toBeCloseTo(ratio, 3)
      }
    }
  })
  it('finds the largest square and keeps the far side still', () => {
    expect(largest(base, 0, 1)).toMatchObject({ w: 200, h: 200, cx: 0, cy: 0 })
    const c = pull(base, 0, largest(base, 0, null), 'e', -100, 0, null)
    expect(c).toMatchObject({ w: 300, h: 200, cx: -50 })
    expect(bounds(base, 90).width).toBeCloseTo(200)
  })
})

describe('image cropper', () => {
  it('cuts exactly the chosen part and leaves the original alone', async () => {
    const src = at('四色 🎨.png')
    const before = await hash(src)
    const r = await crop(src, { crop: { cx: 100, cy: -50, w: 200, h: 100 } }, 'part')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['四色 🎨-cropped.png'])
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width: 200, height: 100 })
    expect(await corners(r.outputs[0]!)).toEqual(['G', 'G', 'G', 'G'])
    expect(await hash(src)).toBe(before)
  })
  it.each([
    ['turn right', { quarter: 1 }, ['B', 'R', 'RG', 'G'], [200, 400]], ['turn left', { quarter: 3 }, ['G', 'RG', 'R', 'B'], [200, 400]], ['half turn', { quarter: 2 }, ['RG', 'B', 'G', 'R'], [400, 200]],
    ['mirror', { mirror: true }, ['G', 'R', 'RG', 'B'], [400, 200]], ['flip', { flip: true }, ['B', 'RG', 'R', 'G'], [400, 200]], ['mirror, then turn right', { mirror: true, quarter: 1 }, ['RG', 'G', 'B', 'R'], [200, 400]]
  ])('%s', async (label, edit, colours, [width, height]) => {
    const r = await crop(at('four.jpg'), edit, `turn ${label}`)
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width, height, format: 'jpeg' })
    expect(await corners(r.outputs[0]!)).toEqual(colours)
  })
  it('straightens without empty corners', async () => {
    const r = await crop(at('四色 🎨.png'), { angle: 12 }, 'straight')
    expect(await corners(r.outputs[0]!, 0.004)).toEqual(['R', 'G', 'B', 'RG'])
    const { width, height } = await sharp(r.outputs[0]).metadata()
    expect(width / height).toBeCloseTo(2, 1)
  })
  it('makes a circle with clear corners, as PNG when needed', async () => {
    const r = await crop(at('four.jpg'), {}, 'circle', { circle: true, ratio: 1 })
    expect(r.made).toEqual(['four-circle.png'])
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width: 200, height: 200, hasAlpha: true })
    expect(await corners(r.outputs[0]!, 0.02)).toEqual(['clear', 'clear', 'clear', 'clear'])
    expect(await corners(r.outputs[0]!, 0.3)).toEqual(['R', 'G', 'B', 'RG'])
  })
  it('keeps movement when cropping, and says so when it cannot', async () => {
    const r = await crop(at('moving.gif'), { crop: { cx: 0, cy: 0, w: 40, h: 20 } }, 'moving')
    expect(await sharp(r.outputs[0], { animated: true }).metadata()).toMatchObject({ pages: 3, width: 40, pageHeight: 20 })
    expect((await crop(at('moving.gif'), { quarter: 1 }, 'moving2')).end).toMatchObject({ type: 'failed', message: expect.stringContaining('moving picture') as string })
  })
  it('reads iPhone photos and explains damaged ones', async () => {
    const r = await crop(at('iPhone 写真.HEIC'), { crop: { cx: 0, cy: 0, w: 300, h: 300 } }, 'heic')
    expect(r.made).toEqual(['iPhone 写真-cropped.jpg'])
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width: 300, height: 300, format: 'jpeg' })
    for (const bad of ['text.heic', 'text.bmp', 'cut.heic']) {
      const f = await crop(at(bad), {}, 'bad')
      expect(f.end, bad).toMatchObject({ type: 'failed', message: 'This picture could not be read.' })
      expect(f.made).toEqual([])
    }
  })
})

describe('image converter', () => {
  const O = { quality: 88, background: '#ffffff' }
  const FORMATS = ['png', 'jpg', 'webp', 'avif', 'gif', 'tiff', 'bmp'] as const
  it.each(FORMATS)('writes %s that opens with the right colours', async (format) => {
    const r = await runIn(dir, converter, [at('四色 🎨.png')], { ...O, format }, `to-${format}`)
    expect(r.end).toMatchObject({ type: 'done' })
    let check = r.outputs[0]!
    if (format === 'bmp') {
      expect((await readFile(check)).subarray(0, 2).toString()).toBe('BM')
      check = at('bmp-check.png')
      await tool('ffmpeg/ffmpeg', ['-v', 'error', '-i', r.outputs[0]!, '-y', check])
    } else expect((await sharp(check).metadata()).format).toBe({ jpg: 'jpeg', avif: 'heif' }[format as string] ?? format)
    expect(await sharp(check).metadata()).toMatchObject({ width: 400, height: 200 })
    expect(await corners(check)).toEqual(['R', 'G', 'B', 'RG'])
  })
  it('reads HEIC and BMP, one bad file does not stop the rest', async () => {
    const r = await runIn(dir, converter, [at('iPhone 写真.HEIC'), at('old 100%d.bmp'), at('text.bmp')], { ...O, format: 'png' }, 'mixed')
    expect(r.end.type).toBe('done')
    expect(r.made.sort()).toEqual(['iPhone 写真.png', 'old 100%d.png'])
    expect(await sharp(join(r.outputDir, 'iPhone 写真.png')).metadata()).toMatchObject({ width: 1280, height: 854 })
    expect(await corners(join(r.outputDir, 'old 100%d.png'))).toEqual(['R', 'G', 'B', 'RG'])
    expect(r.sent.filter((m) => m.type === 'warning')).toMatchObject([{ file: 'text.bmp' }])
  })
  it('matches an independent HEIC decoder', async () => {
    const r = await runIn(dir, converter, [at('iPhone 写真.HEIC')], { ...O, format: 'png' }, 'heic check')
    await tool('ffmpeg/ffmpeg', ['-v', 'error', '-i', 'tests/fixtures/example.heic', '-frames:v', '1', '-y', at('other.png')])
    const small = (p: string): Promise<Buffer> => sharp(p).removeAlpha().resize(40, 27, { fit: 'fill' }).raw().toBuffer()
    const [a, b] = await Promise.all([small(r.outputs[0]!), small(at('other.png'))])
    expect(a.reduce((n, v, i) => n + Math.abs(v - b[i]!), 0) / a.length).toBeLessThan(6)
  })
  it('fills transparency only where it must', async () => {
    const make = async (format: string, background: string) => corners((await runIn(dir, converter, [at('clear.png')], { ...O, format, background }, `clear ${format} ${background}`)).outputs[0]!)
    expect(await make('jpg', '#ffffff')).toEqual(Array(4).fill('RGB'))
    expect(await make('jpg', '#000000')).toEqual(Array(4).fill('black'))
    expect(await make('webp', '#ffffff')).toEqual(Array(4).fill('clear'))
  })
  it('keeps movement from GIF to WebP and takes the first picture otherwise', async () => {
    const r = await runIn(dir, converter, [at('moving.gif')], { ...O, format: 'webp' }, 'anim')
    expect(await sharp(r.outputs[0], { animated: true }).metadata()).toMatchObject({ pages: 3 })
    const still = await runIn(dir, converter, [at('moving.gif')], { ...O, format: 'png' }, 'still')
    expect(await corners(still.outputs[0]!)).toEqual(Array(4).fill('R'))
  })
  it('keeps a wide colour profile, and converts it where the format has none', async () => {
    const p3 = at('wide.png')
    await sharp({ create: { width: 20, height: 20, channels: 3, background: '#e03020' } }).withIccProfile('p3').png().toFile(p3)
    expect((await sharp((await runIn(dir, converter, [p3], { ...O, format: 'jpg' }, 'icc')).outputs[0]).metadata()).icc).toBeDefined()
    const original = await sharp(p3).toColourspace('srgb').raw().toBuffer()
    const plain = await sharp((await runIn(dir, converter, [p3], { ...O, format: 'gif' }, 'icc2')).outputs[0]).raw().toBuffer()
    for (const i of [0, 1, 2]) expect(Math.abs(plain[i]! - original[i]!)).toBeLessThan(6)
  })
  it('shows the real size before saving, and stops when cancelled', async () => {
    const s = await ask(dir, converter, 'sample', { path: at('four.jpg'), ...O, format: 'webp' })
    const r = await runIn(dir, converter, [at('four.jpg')], { ...O, format: 'webp' }, 'sampled')
    expect((s.data as { size: number }).size).toBe((await readFile(r.outputs[0]!)).length)
    const stop = new AbortController()
    const many = await Promise.all(Array.from({ length: 16 }, async (_, i) => { const p = at(`c${i}.heic`); await copyFile('tests/fixtures/example.heic', p); return p }))
    const running = runIn(dir, converter, many, { ...O, format: 'avif' }, 'stopped', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 700)
    const c = await running
    expect(c.end.type).toBe('cancelled')
    expect(c.made).toHaveLength(c.outputs.length)
  })
})

it('the resizer takes HEIC and BMP too', async () => {
  const r = await runIn(dir, resizer, [at('iPhone 写真.HEIC'), at('old 100%d.bmp')], { mode: 'fit', width: 100, height: 100, percent: 50, fill: 'crop', allowEnlarge: false }, 'small')
  expect(r.made.sort()).toEqual(['iPhone 写真-100x67.jpg', 'old 100%d-100x50.bmp'])
})
