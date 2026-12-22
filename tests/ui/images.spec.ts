import { expect, test } from '@playwright/test'
import { copyFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { drop, launch as start, resize, type Running } from './helpers'

const launch = (settings?: object): Promise<Running> => start(settings, {}, process.env['ORRERY_EXE'])
const shot = async (r: Running, name: string): Promise<void> => {
  if (!process.env['ORRERY_SHOTS']) return
  await r.page.waitForTimeout(400)
  await r.page.screenshot({ path: join('screenshots', `${name}.png`) })
}
const art = `<svg width="1200" height="800"><rect width="600" height="400" fill="#b33"/><rect x="600" width="600" height="400" fill="#3a5"/><rect y="400" width="600" height="400" fill="#35b"/><rect x="600" y="400" width="600" height="400" fill="#db4"/><circle cx="420" cy="260" r="150" fill="#fff"/></svg>`
const pixels = (b: Buffer): Promise<Buffer> => sharp(b).flatten().resize(24, 24, { fit: 'fill' }).removeAlpha().raw().toBuffer()

test('the crop on screen is the crop in the file', async () => {
  const r = await launch()
  const { page } = r
  await resize(r, 1280, 720)
  const src = join(r.dir, '四色 🎨.png')
  await sharp(Buffer.from(art)).png().toFile(src)
  await drop(page, [src])
  await page.locator('[data-tool="image-cropper"] .hit').click()
  await expect(page.getByLabel('Width')).toHaveValue('1200')
  await page.getByRole('button', { name: 'Turn right' }).click()
  await page.getByRole('button', { name: 'Mirror' }).click()
  await page.getByLabel('Straighten').fill('7.5')
  const handle = (await page.locator('.handle[data-at="nw"]').boundingBox())!
  await page.mouse.move(handle.x + 11, handle.y + 11)
  await page.mouse.down()
  await page.mouse.move(handle.x + 70, handle.y + 110, { steps: 5 })
  await page.mouse.up()
  await shot(r, 'cropper')
  await page.locator('.crop').focus()
  await page.keyboard.press('ArrowLeft')
  await page.locator('.crop').blur()
  const width = Number(await page.getByLabel('Width').inputValue())
  // Hide the drawn frame, then compare what is behind it with the saved file.
  await page.evaluate(() => { for (const e of document.querySelectorAll<HTMLElement>('.shade, .thirds, .handle')) e.style.visibility = 'hidden' })
  const seen = await page.locator('.crop').screenshot()
  await page.getByRole('button', { name: 'Crop 1 picture' }).click()
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()
  const made = readFileSync(join(r.out, '四色 🎨-cropped.png'))
  expect((await sharp(made).metadata()).width).toBe(width)
  const [a, b] = await Promise.all([pixels(seen), pixels(made)])
  expect(a.reduce((n, v, i) => n + Math.abs(v - b[i]!), 0) / a.length).toBeLessThan(6)
  await page.getByRole('button', { name: 'Back to settings' }).click()
  await page.getByLabel('Shape').selectOption('circle')
  await expect(page.getByLabel('Width')).toHaveValue(await page.getByLabel('Height').inputValue())
  await shot(r, 'cropper-circle')
  expect(r.problems).toEqual([])
  await r.close()
})

test('converts an iPhone photo with a live result', async () => {
  const r = await launch({ homeView: 'list' })
  const { page } = r
  await resize(r, 1280, 720)
  const src = join(r.dir, 'IMG 海 0412.heic')
  copyFileSync('tests/fixtures/example.heic', src)
  await drop(page, [src])
  await page.locator('[data-tool="image-converter"]').first().click()
  await expect(page.locator('.ledger')).toContainText('1280 × 854')
  await expect(page.locator('.plate img')).toHaveJSProperty('naturalWidth', 1280)
  const after = page.locator('.ledger dd').nth(1)
  const first = await after.innerText()
  await page.getByLabel('Quality').fill('40')
  await expect(after).toContainText('JPG')
  await expect(after).not.toHaveText(first)
  await shot(r, 'converter')
  await page.getByLabel('Convert to').selectOption('webp')
  await page.getByRole('button', { name: 'Convert 1 picture to WebP' }).click()
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()
  expect(readdirSync(r.out)).toEqual(['IMG 海 0412.webp'])
  await page.getByRole('button', { name: 'Send to…' }).click()
  await page.locator('.menu li').getByRole('button', { name: 'Resizer' }).click()
  await expect(page.locator('.ruler.x')).toBeVisible()
  await drop(page, [src])
  await page.locator('.strip .pick').nth(1).click()
  await expect(page.locator('.measure .was')).toContainText('1280 × 854')
  expect(r.problems).toEqual([])
  await r.close()
})
