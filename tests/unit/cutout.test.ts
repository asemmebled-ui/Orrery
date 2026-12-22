import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import cutout from '../../src/tools/background-remover/backend'
import { cutOut } from '../../src/worker/cutout'
import { loadImage } from '../../src/worker/images'
import { ask, context, hash, runIn } from './helpers'

// The models are too large for git. "npm run setup:models" fetches them.
const CACHE = 'resources/models'
const have = ['cutout.part'].every((f) => existsSync(join(CACHE, f)))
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
  for (const f of ['cutout.part']) copyFileSync(join(CACHE, f), at(`models/${f}`))
  // A lit ball on a table, in front of a soft wall.
  await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><defs><radialGradient id="b" cx=".35" cy=".3"><stop stop-color="#ff9d7a"/><stop offset=".6" stop-color="#c22f22"/><stop offset="1" stop-color="#5d110c"/></radialGradient><linearGradient id="w" x2="0" y2="1"><stop stop-color="#b9c6cf"/><stop offset="1" stop-color="#93a5b1"/></linearGradient><filter id="s"><feGaussianBlur stdDeviation="14"/></filter></defs><rect width="900" height="430" fill="url(#w)"/><rect y="430" width="900" height="170" fill="#7c5a3c"/><ellipse cx="470" cy="500" rx="170" ry="26" fill="#000" opacity=".5" filter="url(#s)"/><circle cx="450" cy="330" r="170" fill="url(#b)"/></svg>')).jpeg({ quality: 95 }).toFile(at('ボール ball 🔴.jpg'))
  await sharp(at('ボール ball 🔴.jpg')).resize(450, 300).png().toFile(at('small.png'))
  await sharp({ create: { width: 90, height: 60, channels: 4, background: { r: 200, g: 60, b: 40, alpha: 0 } } }).composite([{ input: { create: { width: 40, height: 60, channels: 4, background: '#c83c28' } }, left: 0, top: 0 }]).png().toFile(at('clear.png'))
  await writeFile(at('broken.png'), 'no')
})
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

describe.skipIf(!have)('background remover', () => {
  it('cuts out the subject and leaves the original alone', async () => {
    const file = at('ボール ball 🔴.jpg')
    const before = await hash(file)
    expect((await ask(dir, cutout, 'model', {})).data).toMatchObject({ ready: false, got: 224_005_088 })
    const r = await runIn(dir, cutout, [file], { background: null, crop: false, format: 'png' }, 'cut')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['ボール ball 🔴-cutout.png'])
    const out = r.outputs[0]!
    expect(await sharp(out).metadata()).toMatchObject({ width: 900, height: 600, hasAlpha: true })
    for (const [x, y] of [[450, 330], [330, 330], [570, 330], [450, 200]] as const) expect(await alpha(out, x, y), `${x},${y}`).toBeGreaterThan(245)
    for (const [x, y] of [[20, 20], [880, 20], [150, 300], [780, 300], [880, 590]] as const) expect(await alpha(out, x, y), `${x},${y}`).toBeLessThan(5)
    expect(await hash(file)).toBe(before)
    expect((await ask(dir, cutout, 'model', {})).data).toMatchObject({ ready: true })
  }, 60_000)
  it('fills with a colour, crops, and reports pictures it cannot use', async () => {
    const r = await runIn(dir, cutout, [at('ボール ball 🔴.jpg'), at('broken.png')], { background: '#20a040', crop: true, format: 'jpg' }, 'fill')
    expect(r.made).toEqual(['ボール ball 🔴-cutout.jpg'])
    const m = await sharp(r.outputs[0]!).metadata()
    expect(Math.abs(m.width - 341)).toBeLessThan(14)
    expect(Math.abs(m.height - 341)).toBeLessThan(40)
    const corner = [...await sharp(r.outputs[0]!).extract({ left: 3, top: 3, width: 1, height: 1 }).raw().toBuffer()]
    expect(corner[0]! < 60 && corner[1]! > 140, String(corner)).toBe(true)
    expect(r.sent.filter((s) => s.type === 'warning')).toHaveLength(1)
  }, 60_000)
  it('keeps a result until the app closes, so saving after a preview is quick', async () => {
    // A lookup and a job have different scratch folders, and still share the answer.
    const ctx = { ...context(join(root, 'lookups')), userBinDir: at('updates') }
    const file = at('ボール ball 🔴.jpg')
    const first = await cutOut(ctx, at('models/cutout'), file, await loadImage(ctx, file), 400)
    const t = Date.now()
    const second = await cutOut(ctx, at('models/cutout'), file, await loadImage(ctx, file), 400)
    expect(Date.now() - t).toBeLessThan(1500)
    expect(second.data.equals(first.data)).toBe(true)
  }, 60_000)
  it('stops when asked', async () => {
    const stop = new AbortController()
    setTimeout(() => stop.abort(new Error('Cancelled')), 700)
    const r = await runIn(dir, cutout, [at('small.png')], { background: null, crop: false, format: 'png' }, 'stopped', stop.signal)
    expect([r.end.type, r.made]).toEqual(['cancelled', []])
    // One run of the model cannot be interrupted, and with little memory free it takes far longer than usual.
  }, 60_000)
})
