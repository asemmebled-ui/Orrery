import { expect, test, type Page } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, openWith, ready, resize, shot, type Running } from './helpers'

/** A harbour at dusk, with enough texture to look like a photo. */
async function photo(to: string, tagged = false): Promise<void> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#2d4a6b"/><stop offset=".55" stop-color="#d98e5f"/><stop offset=".62" stop-color="#f0c98d"/></linearGradient><linearGradient id="w" x2="0" y2="1"><stop stop-color="#b9805f"/><stop offset="1" stop-color="#1b3347"/></linearGradient></defs><rect width="1500" height="640" fill="url(#s)"/><rect y="620" width="1500" height="380" fill="url(#w)"/><circle cx="1020" cy="560" r="70" fill="#fbe3b0"/><path d="M0 640 260 470 420 560 640 420 900 640Z" fill="#33465a"/><path d="M330 640 340 330 390 330 400 640Z" fill="#ece4d6"/><rect x="332" y="296" width="66" height="36" fill="#b8402e"/><path d="M700 760 1100 760 1040 830 760 830Z" fill="#7a2f22"/><path d="M880 750 880 520 1030 730Z" fill="#efe6d2"/><text x="775" y="808" font-size="38" font-family="Segoe UI" fill="#f4ead6">SN 4471 K</text>${Array.from({ length: 60 }, (_, i) => `<rect x="${(i * 197) % 1480}" y="${660 + ((i * 61) % 320)}" width="${40 + ((i * 37) % 120)}" height="3" fill="#f0c98d" opacity=".35"/>`).join('')}</svg>`
  const grain = await sharp({ create: { width: 1500, height: 1000, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).png().toBuffer()
  let s = sharp(await sharp(Buffer.from(svg)).composite([{ input: grain, blend: 'soft-light' }]).png().toBuffer())
  if (tagged) s = s.withExif({ IFD0: { Make: 'Lumen', Model: 'Harbour 5', Artist: 'A. Keeper', Software: 'Darkroom 3' }, IFD2: { DateTimeOriginal: '2026:05:04 19:41:12', ExposureTime: '1/250', FNumber: '28/10', FocalLength: '35/1' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 31/1 12/1', GPSLongitudeRef: 'W', GPSLongitude: '9/1 3/1 36/1' } })
  await s.jpeg({ quality: 97 }).toFile(to)
}
async function begin(settings: object): Promise<{ r: Running; page: Page; file: string }> {
  const r = await launch({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'])
  await resize(r, 1280, 720)
  const file = join(r.dir, '港 harbour 🌊.jpg')
  await photo(file, true)
  return { r, page: r.page, file }
}

test('compresses, cleans and covers a photo', async () => {
  const { r, page, file } = await begin({})
  const original = readFileSync(file)
  await openWith(r, 'image-compressor', [file])
  await expect(page.locator('.ledger')).toContainText('% smaller', { timeout: 20_000 })
  const line = page.getByRole('slider', { name: 'Move the line between before and after' })
  await line.focus()
  await page.keyboard.press('ArrowRight')
  await expect(line).toHaveAttribute('aria-valuenow', '52')
  await shot(r, 'image-compressor')
  await page.getByRole('button', { name: 'Actual pixels' }).click()
  await shot(r, 'image-compressor-close')
  await page.getByRole('button', { name: 'Compress 1 picture' }).click()
  await ready(r, 1)

  await openWith(r, 'image-metadata', [file])
  await expect(page.getByText('This picture says where it was taken')).toBeVisible()
  await expect(page.locator('.alert')).toContainText('48.52000° N, 9.06000° W')
  await expect(page.locator('.details')).toContainText('GPS Latitude side')
  await shot(r, 'image-metadata')
  await page.getByRole('button', { name: 'Save a clean copy' }).click()
  await ready(r, 1)

  await openWith(r, 'image-redact', [file])
  await expect(page.getByRole('button', { name: 'Cover and save' })).toBeDisabled()
  const area = page.locator('.covers')
  const b = (await area.boundingBox())!
  const drag = async (x0: number, y0: number, x1: number, y1: number): Promise<void> => {
    await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 4 })
    await page.mouse.up()
  }
  await drag(0.5, 0.76, 0.66, 0.82)
  await expect(page.locator('.cover-box')).toHaveCount(1)
  await drag(0.2, 0.27, 0.29, 0.66)
  await page.getByRole('radio', { name: 'Pixels' }).or(page.getByRole('button', { name: 'Pixels' })).first().click()
  await expect(page.getByText('can sometimes be worked out again')).toBeVisible()
  await expect(area).toHaveAttribute('data-pending', 'false', { timeout: 15_000 })
  await shot(r, 'image-redact')
  await page.getByRole('button', { name: 'Cover and save 1 picture' }).click()
  await ready(r, 1)
  const made = readdirSync(r.out).sort()
  expect(made).toEqual(['港 harbour 🌊-clean.jpg', '港 harbour 🌊-compressed.jpg', '港 harbour 🌊-redacted.jpg'])
  // The middle of the first box is the box colour, whatever was there before.
  const [red] = await sharp(join(r.out, made[2]!)).extract({ left: 870, top: 790, width: 1, height: 1 }).raw().toBuffer()
  expect(red).toBeLessThan(30)
  expect(readFileSync(file).equals(original)).toBe(true)
  expect(r.problems).toEqual([])
  await r.close()
})

test('adjusts and marks a photo', async () => {
  const { r, page, file } = await begin({ theme: 'atlas' })
  const logo = join(r.dir, 'logo.png')
  writeFileSync(logo, await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><circle cx="150" cy="150" r="130" fill="none" stroke="#fff" stroke-width="22"/><path d="M150 50 180 150 150 250 120 150Z" fill="#fff"/></svg>')).png().toBuffer())
  await openWith(r, 'image-adjust', [file])
  await expect(page.locator('canvas[data-ready]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save 1 picture' })).toBeDisabled()
  await page.getByRole('button', { name: 'Film', exact: true }).click()
  await shot(r, 'image-adjust')
  await page.getByText('Curves', { exact: true }).click()
  const curve = (await page.locator('.curve').boundingBox())!
  await page.mouse.move(curve.x + curve.width * 0.3, curve.y + curve.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(curve.x + curve.width * 0.28, curve.y + curve.height * 0.8, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('.curve ellipse')).toHaveCount(3)
  await shot(r, 'image-adjust-curves')
  await page.getByRole('button', { name: 'Save 1 picture' }).click()
  await ready(r, 1)

  await openWith(r, 'image-watermark', [file])
  await page.getByLabel('Words', { exact: true }).last().fill('© 港 Harbour Office')
  await page.getByRole('button', { name: 'Bottom left' }).click()
  await page.waitForTimeout(500)
  await shot(r, 'image-watermark')
  await page.getByText('Repeat across the picture').click()
  await page.waitForTimeout(500)
  await shot(r, 'image-watermark-repeat')
  await page.getByRole('button', { name: 'Mark 1 picture' }).click()
  await ready(r, 1)
  expect(readdirSync(r.out).sort()).toEqual(['港 harbour 🌊-adjusted.jpg', '港 harbour 🌊-marked.jpg'])
  expect(r.problems).toEqual([])
  await r.close()
})
