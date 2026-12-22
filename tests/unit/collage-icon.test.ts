import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import collage from '../../src/tools/collage-maker/backend'
import { arrange, LAYOUTS, SHAPES, shown, type Shape } from '../../src/tools/collage-maker/layout'
import icons from '../../src/tools/icon-maker/backend'
import { ask, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const pixel = async (file: string, x: number, y: number): Promise<number[]> => [...(await sharp(file).toColourspace('srgb').ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())]
const near = (got: number[], want: number[], by = 6): void => want.forEach((v, i) => expect(Math.abs(got[i]! - v), `${got} is not ${want}`).toBeLessThanOrEqual(by))
const flat = (w: number, h: number, c: string) => sharp({ create: { width: w, height: h, channels: 3, background: c } })

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery collage 写真 📷 '))
  await flat(600, 400, '#c02020').png().toFile(at('赤 red 🍎.png'))
  await flat(300, 500, '#20a040').jpeg({ quality: 98 }).toFile(at('green.jpg'))
  await flat(800, 300, '#2040c0').webp({ lossless: true }).toFile(at('blue.webp'))
  await writeFile(at('broken.png'), 'no')
  await writeFile(at('mark ★.png'), await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect x="200" y="200" width="400" height="400" fill="#e07020"/></svg>')).png().toBuffer())
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('collage layouts', () => {
  const base = { columns: null, size: 2400, gap: 1.5, margin: 2, round: 0 }
  it('never overlap, never leave the page, and fill it, for every layout, shape and count', () => {
    const pool = [[3, 2], [2, 3], [16, 9], [1, 1], [9, 16], [4, 1]].map(([w, h]) => ({ width: w! * 100, height: h! * 100 }))
    for (const layout of LAYOUTS) for (const shape of Object.keys(SHAPES) as Shape[]) for (const n of [1, 2, 3, 5, 8, 17, 60]) {
      const name = `${layout} ${shape} ${n}`
      const p = arrange(Array.from({ length: n }, (_, i) => pool[(i * 5 + n) % pool.length]!), { ...base, layout, shape, gap: n > 20 ? 0.3 : 1.5 })
      expect(Math.max(p.width, p.height), name).toBe(2400)
      const want = SHAPES[shape]
      if (want) expect(p.width / p.height, name).toBeCloseTo(want, 2)
      const m = Math.round(2400 * 0.02)
      expect(p.cells, name).toHaveLength(n)
      for (const c of p.cells) {
        expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= p.width && c.y + c.h <= p.height, name).toBe(true)
        expect(Math.min(c.w, c.h), name).toBeGreaterThan(0)
      }
      for (const [i, a] of p.cells.entries()) for (const b of p.cells.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name} overlap`).toBe(true)
      // Reaches the border on the right and at the bottom.
      if (want === null || want >= 1) expect(Math.abs(Math.max(...p.cells.map((c) => c.x + c.w)) - (p.width - (want === null ? m * (p.width / Math.max(p.width, p.height)) : m))), name).toBeLessThanOrEqual(3)
      expect(Math.abs(Math.min(...p.cells.map((c) => c.x)) - Math.min(...p.cells.map((c) => c.y))), name).toBeLessThanOrEqual(1)
    }
  })
  it('crops nothing when the shape is free', () => {
    const sizes = [{ width: 600, height: 400 }, { width: 300, height: 500 }, { width: 800, height: 300 }, { width: 500, height: 500 }]
    for (const layout of ['balanced', 'row', 'column'] as const) arrange(sizes, { ...base, layout, shape: 'auto' }).cells.forEach((c, i) => expect(Math.abs(c.w / c.h / (sizes[i]!.width / sizes[i]!.height) - 1), layout).toBeLessThan(0.02))
  })
  it('shows the chosen part of a picture', () => {
    expect(shown({ width: 400, height: 200 }, { width: 100, height: 100 }, { x: 0.5, y: 0.5, zoom: 1 })).toEqual({ x: 100, y: 0, w: 200, h: 200 })
    expect(shown({ width: 400, height: 200 }, { width: 100, height: 100 }, { x: 1, y: 0, zoom: 2 })).toEqual({ x: 300, y: 0, w: 100, h: 100 })
  })
})

describe('collage maker', () => {
  const o = { layout: 'row', shape: 'auto', columns: null, size: 1200, gap: 1, margin: 1, round: 0, background: '#ffffff', format: 'png', views: [] }
  it('places each picture where the plan says', async () => {
    const files = [at('赤 red 🍎.png'), at('green.jpg'), at('blue.webp')]
    const before = await Promise.all(files.map(hash))
    for (const layout of LAYOUTS) {
      const r = await runIn(dir, collage, files, { ...o, layout, shape: layout === 'feature' ? '4:3' : 'auto' }, `c ${layout}`)
      expect(r.made).toEqual(['赤 red 🍎-collage.png'])
      const plan = arrange([{ width: 600, height: 400 }, { width: 300, height: 500 }, { width: 800, height: 300 }], { ...o, layout, shape: layout === 'feature' ? '4:3' : 'auto' })
      const meta = await sharp(r.outputs[0]!).metadata()
      expect([meta.width, meta.height], layout).toEqual([plan.width, plan.height])
      for (const [i, c] of [[192, 32, 32], [32, 160, 64], [32, 64, 192]].entries()) { const q = plan.cells[i]!; near(await pixel(r.outputs[0]!, q.x + 2, q.y + 2), c); near(await pixel(r.outputs[0]!, q.x + q.w - 3, q.y + q.h - 3), c) }
      near(await pixel(r.outputs[0]!, 1, 1), [255, 255, 255, 255])
    }
    expect(await Promise.all(files.map(hash))).toEqual(before)
  })
  it('rounds corners on a clear background, and names a broken picture', async () => {
    const r = await runIn(dir, collage, [at('赤 red 🍎.png'), at('green.jpg')], { ...o, round: 5, margin: 0, background: null }, 'round')
    expect((await pixel(r.outputs[0]!, 0, 0))[3]).toBe(0)
    near(await pixel(r.outputs[0]!, 200, 200), [192, 32, 32, 255])
    expect((await runIn(dir, collage, [at('green.jpg'), at('broken.png')], o, 'no')).end).toMatchObject({ message: '"broken.png" could not be read.' })
    expect((await runIn(dir, collage, [at('green.jpg')], o, 'no')).end).toMatchObject({ message: 'A collage needs at least two pictures.' })
  })
})

describe('icon maker', () => {
  const o = { make: 'ico', sizes: [16, 24, 32, 48, 64, 128, 256], fit: 'whole', trim: false, padding: 0, background: null, round: 0, site: 'Harbour "Office" 港', theme: '#14233c' }
  it('makes an icon other programs can open, with every size inside', async () => {
    const before = await hash(at('mark ★.png'))
    const r = await runIn(dir, icons, [at('mark ★.png')], o, 'ico')
    expect(r.made).toEqual(['mark ★.ico'])
    const probe = JSON.parse(await tool('ffmpeg/ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', r.outputs[0]!])) as { streams: { width: number; height: number; codec_name: string }[] }
    expect(probe.streams.map((s) => [s.width, s.height, s.codec_name])).toEqual([...o.sizes.slice(0, -1).map((n) => [n, n, 'bmp']), [256, 256, 'png']])
    await mkdir(at('opened'))
    for (const [i, n] of o.sizes.entries()) {
      const png = at(`opened/${n}.png`)
      await tool('ffmpeg/ffmpeg', ['-v', 'error', '-i', r.outputs[0]!, '-map', `0:${i}`, '-frames:v', '1', '-update', '1', png])
      near(await pixel(png, n / 2, n / 2), [224, 112, 32, 255], 4)
      expect((await pixel(png, 0, 0))[3], String(n)).toBe(0)
    }
    expect(await hash(at('mark ★.png'))).toBe(before)
  })
  it('makes a complete website set in its own folder', async () => {
    for (const again of [1, 2]) {
      const r = await runIn(dir, icons, [at('mark ★.png')], { ...o, make: 'web' }, 'web')
      const folder = join(dir, 'web', `mark ★ favicon${again === 2 ? ' (2)' : ''}`)
      expect((await readdir(folder)).sort()).toEqual(['android-chrome-192x192.png', 'android-chrome-512x512.png', 'apple-touch-icon.png', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon.ico', 'maskable-512x512.png', 'paste into your page.html', 'site.webmanifest'])
      expect(r.outputs).toHaveLength(9)
      for (const f of r.outputs.filter((p) => p.endsWith('.png'))) { const n = Number(/(\d+)x/.exec(basename(f))?.[1] ?? 180); const m = await sharp(f).metadata(); expect([m.width, m.height], f).toEqual([n, n]) }
      near(await pixel(join(folder, 'apple-touch-icon.png'), 1, 1), [255, 255, 255, 255])
      const m = JSON.parse(await readFile(join(folder, 'site.webmanifest'), 'utf8')) as { name: string; icons: { src: string }[] }
      expect(m.name).toBe('Harbour "Office" 港')
      const made = await readdir(folder)
      const html = await readFile(join(folder, 'paste into your page.html'), 'utf8')
      for (const name of [...m.icons.map((i) => i.src), ...[...html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]!)]) expect(made, name).toContain(name.slice(1))
    }
  })
  it('trims, pads, rounds and fills', async () => {
    const one = async (patch: object): Promise<string> => (await ask(dir, icons, 'sample', { path: at('mark ★.png'), ...o, ...patch })).files[0]!
    expect((await pixel(await one({}), 40, 128))[3]).toBe(0)
    near(await pixel(await one({ trim: true }), 2, 128), [224, 112, 32, 255])
    expect((await pixel(await one({ trim: true, padding: 0.2 }), 40, 128))[3]).toBe(0)
    const round = await one({ background: '#2040c0', round: 0.5 })
    expect((await pixel(round, 4, 4))[3]).toBe(0)
    near(await pixel(round, 128, 6), [32, 64, 192, 255])
  })
  it('explains broken files, handles HEIC, and leaves no empty folder behind', async () => {
    const bad = await runIn(dir, icons, [at('broken.png')], { ...o, make: 'web' }, 'none')
    expect(bad.end).toMatchObject({ message: 'This picture could not be read.' })
    expect(bad.made).toEqual([])
    expect((await runIn(dir, icons, [resolve('tests/fixtures/example.heic')], { ...o, fit: 'fill' }, 'heic')).made).toEqual(['example.ico'])
    const stop = new AbortController()
    stop.abort(new Error('Cancelled'))
    const stopped = await runIn(dir, icons, [at('mark ★.png')], { ...o, make: 'web' }, 'stopped', stop.signal)
    expect([stopped.end.type, stopped.made]).toEqual(['cancelled', []])
  })
})
