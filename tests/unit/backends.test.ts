import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Backend } from '../../src/shared/backend'
import { outputName, safeName, writeOutput } from '../../src/worker/output'
import { hash, runIn } from './helpers'
import checksum from '../../src/tools/checksum/backend'
import resizer from '../../src/tools/image-resizer/backend'

let dir = ''
let photo = ''
const FIT = { mode: 'fit', width: 200, height: 200, percent: 50, fill: 'crop', allowEnlarge: false }

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery test 日本語 📷 '))
  photo = join(dir, '海 と 星 ✨.jpg')
  await sharp({ create: { width: 800, height: 600, channels: 3, background: '#d0a85e' } }).jpeg().withExif({ IFD0: { Artist: 'x' } }).toFile(photo)
})
afterAll(() => rm(dir, { recursive: true, force: true }))

const run = (backend: Backend, files: string[], options: object, out: string, signal?: AbortSignal) => runIn(dir, backend, files, options, out, signal)

describe('image resizer', () => {
  it('makes a real picture of the right size and leaves the original alone', async () => {
    const before = await hash(photo)
    const r = await run(resizer, [photo], FIT, 'fit')
    expect(r.end.type).toBe('done')
    expect(r.made).toEqual(['海 と 星 ✨-200x150.jpg'])
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width: 200, height: 150, format: 'jpeg' })
    expect(await hash(photo)).toBe(before)
  })
  it('never overwrites: a second run gets a new name', async () => {
    await run(resizer, [photo], FIT, 'twice')
    const r = await run(resizer, [photo], FIT, 'twice')
    expect(r.made.sort()).toEqual(['海 と 星 ✨-200x150 (2).jpg', '海 と 星 ✨-200x150.jpg'])
  })
  it('hits exact sizes and respects camera rotation', async () => {
    const turned = join(dir, 'turned.jpg')
    await sharp({ create: { width: 800, height: 600, channels: 3, background: '#123' } }).withMetadata({ orientation: 6 }).jpeg().toFile(turned)
    const exact = await run(resizer, [photo], { ...FIT, mode: 'exact', width: 120, height: 300 }, 'exact')
    expect(await sharp(exact.outputs[0]).metadata()).toMatchObject({ width: 120, height: 300 })
    const upright = await run(resizer, [turned], FIT, 'turned')
    expect(await sharp(upright.outputs[0]).metadata()).toMatchObject({ width: 150, height: 200 })
  })
  it.each(['png', 'webp', 'avif', 'gif', 'tiff'] as const)('keeps %s as it is', async (format) => {
    const src = join(dir, `sample.${format}`)
    await sharp({ create: { width: 90, height: 60, channels: 4, background: { r: 200, g: 20, b: 20, alpha: 0.5 } } }).toFormat(format).toFile(src)
    const r = await run(resizer, [src], { ...FIT, mode: 'percent' }, `f-${format}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(await sharp(r.outputs[0]).metadata()).toMatchObject({ width: 45, height: 30, format: format === 'avif' ? 'heif' : format })
  })
  it('keeps every frame of an animated GIF', async () => {
    const src = join(dir, 'moving.gif')
    const frames = await Promise.all(['#f00', '#0f0', '#00f'].map((background) => sharp({ create: { width: 80, height: 40, channels: 3, background } }).png().toBuffer()))
    await sharp(frames, { join: { animated: true } }).gif().toFile(src)
    const r = await run(resizer, [src], { ...FIT, mode: 'percent' }, 'gif')
    expect(await sharp(r.outputs[0], { animated: true }).metadata()).toMatchObject({ pages: 3, width: 40, pageHeight: 20 })
  })
  it('explains damaged and wrong files, and leaves nothing behind', async () => {
    const bad = join(dir, 'damaged.jpg')
    await writeFile(bad, (await readFile(photo)).subarray(0, 700))
    const wrong = join(dir, 'really text.png')
    await writeFile(wrong, 'not a picture')
    for (const file of [bad, wrong, join(dir, 'gone.png')]) {
      const r = await run(resizer, [file], FIT, 'bad')
      expect(r.end, file).toMatchObject({ type: 'failed' })
      expect(r.end.type === 'failed' && r.end.message).not.toMatch(/Error|undefined/)
      expect(r.made).toEqual([])
    }
  })
  it('finishes the good files in a mixed batch and reports the bad one', async () => {
    const wrong = join(dir, 'fake.png')
    await writeFile(wrong, 'nope')
    const r = await run(resizer, [photo, wrong], FIT, 'mixed')
    expect(r.end.type).toBe('done')
    expect(r.outputs).toHaveLength(1)
    expect(r.sent.filter((m) => m.type === 'warning')).toMatchObject([{ file: 'fake.png' }])
  })
  it('stops when cancelled midway, without partial files', async () => {
    const stop = new AbortController()
    const many = await Promise.all(Array.from({ length: 24 }, async (_, i) => {
      const p = join(dir, `big ${i}.png`)
      await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#456' } }).png({ compressionLevel: 1 }).toFile(p)
      return p
    }))
    const running = run(resizer, many, FIT, 'cancel', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 60)
    const r = await running
    expect(r.end.type).toBe('cancelled')
    expect(r.outputs.length).toBeLessThan(24)
    expect(r.made).toHaveLength(r.outputs.length)
  })
})

describe('checksums', () => {
  it('match the published values for "abc"', async () => {
    const p = join(dir, 'ä b c.bin')
    await writeFile(p, 'abc')
    const r = await run(checksum, [p], {}, 'sum')
    expect(r.end).toMatchObject({ type: 'done', data: [{ md5: '900150983cd24fb0d6963f7d28e17f72', sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d', sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' }] })
  })
  it('handles an empty file and a missing one', async () => {
    const p = join(dir, 'empty')
    await writeFile(p, '')
    expect((await run(checksum, [p], {}, 'sum')).end).toMatchObject({ type: 'done', data: [{ md5: 'd41d8cd98f00b204e9800998ecf8427e' }] })
    expect((await run(checksum, [join(dir, 'nope')], {}, 'sum')).end).toMatchObject({ type: 'failed', message: 'The file is no longer there.' })
  })
  it('stops when cancelled midway', async () => {
    const p = join(dir, 'large.bin')
    await writeFile(p, Buffer.alloc(300_000_000))
    const stop = new AbortController()
    const running = run(checksum, [p], {}, 'sum', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 40)
    expect((await running).end.type).toBe('cancelled')
  })
})

describe('output names', () => {
  const quiet = { reserved: () => {}, committed: () => {}, released: () => {} }
  it('are always safe on Windows', () => {
    expect(safeName('a<b>:"/\\|?*c. ')).toBe('a_b________c')
    expect(safeName('CON')).toBe('_CON')
    expect(safeName('...')).toBe('file')
    expect(safeName('../../evil')).not.toMatch(/[\\/]/)
    expect(outputName({ from: 'C:\\x\\movie.final.MP4', suffix: '-cut' })).toEqual({ stem: 'movie.final-cut', ext: 'mp4' })
  })
  it('stay unique when many are made at once', async () => {
    const out = join(dir, 'race')
    await mkdir(out)
    const made = await Promise.all(Array.from({ length: 20 }, (_, i) => writeOutput(out, { name: 'same', ext: 'txt' }, (t) => writeFile(t, String(i)), quiet)))
    expect(new Set(made).size).toBe(20)
    expect((await Promise.all(made.map((m) => readFile(m, 'utf8')))).sort()).toEqual(Array.from({ length: 20 }, (_, i) => String(i)).sort())
  })
  it('reject a tool that writes nothing', async () => {
    const out = join(dir, 'nothing')
    await expect(writeOutput(out, { name: 'x', ext: 'txt' }, async () => {}, quiet)).rejects.toThrow(/without producing/)
    expect(await readdir(out)).toEqual([])
  })
})
