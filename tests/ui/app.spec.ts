import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import type { OrreryApi } from '../../src/shared/ipc'
import { drop, launch as start, type Running } from './helpers'

declare const window: Window & { orrery: OrreryApi; require?: unknown; process?: unknown }
// `npm run test:packaged` points this at the built program instead of the development build.
const launch = (settings?: object): Promise<Running> => start(settings, {}, process.env['ORRERY_EXE'])
const sha = (p: string): string => createHash('sha256').update(readFileSync(p)).digest('hex')

async function photo(r: Running, name: string, width = 1600, height = 1000): Promise<string> {
  const p = join(r.dir, name)
  await sharp({ create: { width, height, channels: 3, background: '#27496b' } }).jpeg().toFile(p)
  return p
}

test('drop a picture, resize it, send the result on, and check it', async () => {
  const r = await launch()
  const { page } = r
  const src = await photo(r, '港 の 夕方 🌅.jpg')
  const before = sha(src)

  await drop(page, [src])
  await expect(page.locator('.held h2')).toHaveText('港 の 夕方 🌅.jpg')
  // Every tool that takes a JPG lights up, and nothing else.
  await expect.poll(() => page.locator('.star[data-lit="true"]').evaluateAll((all) => all.map((s) => s.closest('[data-tool]')?.getAttribute('data-tool') ?? s.querySelector('[data-tool]')?.getAttribute('data-tool')).sort())).toEqual([
    'archives', 'background-remover', 'bulk-renamer', 'checksum', 'collage-maker', 'colour-lab', 'file-encryption', 'icon-maker', 'image-adjust', 'image-compressor', 'image-converter', 'image-cropper', 'image-metadata',
    'image-redact', 'image-resizer', 'image-to-text', 'image-upscaler', 'image-watermark', 'images-to-pdf', 'qr-codes', 'screenshot'
  ])
  await page.locator('[data-tool="image-resizer"] .hit').click()
  await expect(page.locator('.ruler.x')).toHaveText('1600 px')
  await page.getByLabel('Width').fill('640')
  await expect(page.locator('.ruler.y')).toHaveText('400 px')
  const box = async (s: string) => (await page.locator(s).boundingBox())!
  const [image, side, base, button] = [await box('.measure img'), await box('.ruler.y'), await box('.ruler.x'), await box('.btn.primary')]
  expect(image.width / image.height).toBeCloseTo(1.6, 1)
  expect(Math.abs(side.height - image.height)).toBeLessThan(2)
  expect(side.x - (image.x + image.width)).toBeLessThan(30)
  expect(Math.abs(base.width - image.width)).toBeLessThan(2)
  expect(button.x + button.width).toBeLessThan(await page.evaluate(() => innerWidth))
  await page.getByRole('button', { name: 'Resize 1 picture' }).click()
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()

  const out = join(r.out, '港 の 夕方 🌅-640x400.jpg')
  expect(readdirSync(r.out)).toEqual(['港 の 夕方 🌅-640x400.jpg'])
  expect(await sharp(readFileSync(out)).metadata()).toMatchObject({ width: 640, height: 400, format: 'jpeg' })
  expect(sha(src)).toBe(before)

  await page.getByRole('button', { name: 'Send to…' }).click()
  await page.locator('.menu li').getByRole('button', { name: 'Checksums' }).click()
  await page.getByLabel('Compare with a published value').fill(`SHA256: ${sha(out).toUpperCase()}`)
  await page.getByRole('button', { name: 'Check 1 file' }).click()
  await expect(page.locator('.verdict')).toContainText('Match.')
  expect(r.problems).toEqual([])
  await r.close()
})

test('explains a damaged picture and a file of the wrong type', async () => {
  const r = await launch()
  const bad = join(r.dir, 'broken.png')
  writeFileSync(bad, 'not a picture')
  await drop(r.page, [bad])
  await r.page.locator('[data-tool="image-resizer"] .hit').click()
  await r.page.getByRole('button', { name: 'Resize 1 picture' }).click()
  await expect(r.page.getByRole('heading', { name: 'This picture could not be read.' })).toBeVisible()
  expect(existsSync(r.out) ? readdirSync(r.out) : []).toEqual([])
  const wrong = join(r.dir, 'song.mp3')
  writeFileSync(wrong, 'x')
  await drop(r.page, [wrong])
  await expect(r.page.getByRole('alert')).toContainText('Resizer cannot use song.mp3')
  await r.close()
})

test('cancels a real job midway and can run it again', async () => {
  const r = await launch({ homeView: 'list' })
  const big = join(r.dir, 'big file.bin')
  writeFileSync(big, '')
  truncateSync(big, 6_000_000_000)
  await drop(r.page, [big])
  await r.page.locator('[data-tool="checksum"]').first().click()
  await r.page.getByRole('button', { name: 'Check 1 file' }).click()
  const dial = r.page.locator('.outcome [role="progressbar"]')
  await expect.poll(async () => Number(await dial.getAttribute('aria-valuenow'))).toBeGreaterThan(1)
  await r.page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(r.page.getByRole('heading', { name: 'Stopped' })).toBeVisible()
  await r.page.getByRole('button', { name: 'Try again' }).click()
  await expect(dial).toBeVisible()
  await r.page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(r.page.getByRole('heading', { name: 'Stopped' })).toBeVisible()
  await r.close()
})

test('works from the keyboard and remembers choices', async () => {
  const r = await launch()
  const { page } = r
  await page.keyboard.press('l')
  await expect(page.locator('.catalogue')).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('make smaller')
  for (const name of ['Compress PDF', 'Compressor', 'Compress to size']) await expect(page.locator('.option', { hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('resize')
  await expect(page.locator('.option').first()).toContainText('Resizer')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Resizer', level: 1 })).toBeVisible()
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Favourites' })).toBeVisible()
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('https://youtu.be/abc')
  await expect(page.locator('.option').first()).toContainText('YouTube downloader')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('YouTube link')).toHaveValue('https://youtu.be/abc')
  await page.keyboard.press('Control+,')
  await page.getByRole('radio', { name: /Atlas/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'atlas')
  await expect.poll(() => JSON.parse(readFileSync(join(r.dir, 'profile', 'orrery.json'), 'utf8'))).toMatchObject({ favourites: ['image-resizer'], settings: { theme: 'atlas', homeView: 'list', outputDir: r.out } })
  expect(r.problems).toEqual([])
  await r.close()
})

test('walks the chart with arrow keys and opens a star with Enter', async () => {
  const r = await launch()
  await r.page.locator('[data-tool="image-resizer"]').focus()
  await r.page.keyboard.press('ArrowRight')
  expect(await r.page.evaluate(() => document.activeElement?.getAttribute('data-tool'))).not.toBe('image-resizer')
  await r.page.keyboard.press('ArrowLeft')
  await r.page.locator('[data-tool="image-resizer"]').focus()
  await r.page.keyboard.press('Enter')
  await expect(r.page.getByRole('heading', { name: 'Resizer', level: 1 })).toBeVisible()
  await r.close()
})

test('takes a pasted screenshot', async () => {
  const r = await launch()
  const png = (await sharp({ create: { width: 30, height: 20, channels: 3, background: '#fff' } }).png().toBuffer()).toString('base64')
  await r.page.evaluate((data) => {
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }))
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, png)
  await expect(r.page.locator('.held h2')).toContainText('Pasted')
  await r.close()
})

test('the interface is locked down', async () => {
  const r = await launch()
  const seen = await r.page.evaluate(async () => {
    const attempt = (p: Promise<unknown>): Promise<string> => p.then(() => 'allowed', (e: Error) => e.message)
    const script = document.createElement('script')
    script.textContent = 'window.injected = true'
    document.body.append(script)
    // A timer leaves the debugger's own call, which is exempt from the policy.
    const evaluated = await new Promise<boolean>((done) => setTimeout(() => {
      try { new Function('return 1')(); done(true) } catch { done(false) }
    }))
    return {
      node: typeof window.require !== 'undefined' || typeof window.process !== 'undefined',
      injected: 'injected' in window,
      evaluated,
      open: await attempt(window.orrery.call('files:open', 'C:\\Windows\\System32\\calc.exe')),
      badShape: await attempt(window.orrery.call('jobs:start', { toolId: '../x', files: [], options: {} })),
      network: await attempt(fetch('https://example.com')),
      media: (await fetch('app://orrery/media/guess')).status,
      escape: (await fetch('app://orrery/..%5c..%5cpackage.json')).status,
      popup: window.open('https://example.com') === null
    }
  })
  expect(seen).toMatchObject({ node: false, injected: false, evaluated: false, open: 'Orrery can only open files it made.', media: 404, escape: 404, popup: true })
  expect(seen.badShape).toContain('not valid')
  expect(seen.network).not.toBe('allowed')
  await r.close()
})
