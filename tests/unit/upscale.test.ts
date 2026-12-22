import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import upscale from '../../src/tools/image-upscaler/backend'
import { whyNot } from '../../src/worker/upscale'
import { ask, hash, runIn } from './helpers'

// The models are too large for git. "npm run setup:models" fetches them.
const CACHE = 'resources/models'
const have = ['upscale.part'].every((f) => existsSync(join(CACHE, f)))
let root = ''
let dir = ''
const at = (n: string): string => join(dir, n)
const alpha = async (f: string, x: number, y: number): Promise<number> => (await sharp(f).ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())[3]!

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'orrery ai 写真 🤖 '))
  dir = join(root, 'job')
  mkdirSync(dir)
  // The app keeps this folder next to the ones its jobs use.
  mkdirSync(join(root, 'lookups'))
  if (!have) return
  mkdirSync(at('models'))
  for (const f of ['upscale.part']) copyFileSync(join(CACHE, f), at(`models/${f}`))
  // A lit ball on a table, in front of a soft wall.
  await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><defs><radialGradient id="b" cx=".35" cy=".3"><stop stop-color="#ff9d7a"/><stop offset=".6" stop-color="#c22f22"/><stop offset="1" stop-color="#5d110c"/></radialGradient><linearGradient id="w" x2="0" y2="1"><stop stop-color="#b9c6cf"/><stop offset="1" stop-color="#93a5b1"/></linearGradient><filter id="s"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="900" height="430" fill="url(#w)"/><rect y="430" width="900" height="170" fill="#7c5a3c"/><ellipse cx="470" cy="500" rx="170" ry="26" fill="#000" opacity=".5" filter="url(#s)"/><circle cx="450" cy="330" r="170" fill="url(#b)"/></svg>')).jpeg({ quality: 95 }).toFile(at('ボール ball 🔴.jpg'))
  await sharp(at('ボール ball 🔴.jpg')).resize(450, 300).png().toFile(at('small.png'))
  await sharp({ create: { width: 90, height: 60, channels: 4, background: { r: 200, g: 60, b: 40, alpha: 0 } } }).composite([{ input: { create: { width: 40, height: 60, channels: 4, background: '#c83c28' } }, left: 0, top: 0 }]).png().toFile(at('clear.png'))
  await writeFile(at('broken.png'), 'no')
})
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

describe.skipIf(!have)('upscaler', () => {
  const o = { times: 4, subject: 'photo', format: 'png' }
  it('enlarges to exactly 2x and 4x, and keeps the picture the same', async () => {
    const before = await hash(at('small.png'))
    for (const times of [2, 4]) {
      const r = await runIn(dir, upscale, [at('small.png')], { ...o, times, subject: times === 2 ? 'drawing' : 'photo' }, `up${times}`)
      expect(r.end).toMatchObject({ type: 'done' })
      expect(r.made).toEqual([`small-${times}x.png`])
      expect(await sharp(r.outputs[0]!).metadata()).toMatchObject({ width: 450 * times, height: 300 * times })
      const [a, b] = await Promise.all([at('small.png'), r.outputs[0]!].map((f) => sharp(f).resize(90, 60, { fit: 'fill' }).removeAlpha().raw().toBuffer()))
      expect(a!.reduce((n, v, i) => n + Math.abs(v - b![i]!), 0) / a!.length).toBeLessThan(6)
      expect(r.sent.some((m) => m.type === 'progress' && m.fraction !== null && m.fraction > 0 && m.fraction < 1)).toBe(true)
    }
    expect(await hash(at('small.png'))).toBe(before)
  }, 60_000)
  it('keeps clear parts clear, and shows both versions of a part', async () => {
    const r = await runIn(dir, upscale, [at('clear.png')], o, 'clear')
    expect([await alpha(r.outputs[0]!, 60, 120), await alpha(r.outputs[0]!, 300, 120)]).toEqual([255, 0])
    const s = await ask(dir, upscale, 'sample', { path: at('ボール ball 🔴.jpg'), times: 2, subject: 'photo', x: 1, y: 0 })
    expect(s.data).toMatchObject({ width: 720, height: 480, area: { left: 540, top: 0, width: 360, height: 240 } })
    for (const f of s.files) expect((await sharp(f).metadata()).width).toBe(720)
  }, 60_000)
  it('explains what it cannot do, and stops when asked', async () => {
    expect((await runIn(dir, upscale, [at('broken.png')], o, 'no')).end).toMatchObject({ message: 'This picture could not be read.' })
    await sharp({ create: { width: 7200, height: 7200, channels: 3, background: '#888' } }).png().toFile(at('huge.png'))
    expect((await runIn(dir, upscale, [at('huge.png')], o, 'no')).end).toMatchObject({ message: 'This picture is already too large to enlarge this much.' })
    await sharp(at('ボール ball 🔴.jpg')).resize(1800, 1200).png().toFile(at('mid.png'))
    const stop = new AbortController()
    setTimeout(() => stop.abort(new Error('Cancelled')), 900)
    const r = await runIn(dir, upscale, [at('mid.png')], o, 'stopped', stop.signal)
    expect([r.end.type, r.made]).toEqual(['cancelled', []])
  }, 60_000)
})

it('explains graphics card problems in plain words', () => {
  expect(whyNot('invalid gpu device').message).toContain('graphics card with Vulkan')
  expect(whyNot('vkAllocateMemory failed -2').message).toBe('The graphics card ran out of memory.')
  expect(whyNot('something else').message).toBe('The picture could not be enlarged.')

})
