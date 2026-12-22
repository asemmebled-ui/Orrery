import { test } from '@playwright/test'
import { join } from 'node:path'
import sharp from 'sharp'
import { drop, launch, resize } from '../ui/helpers'

// Not a test: takes the pictures used to judge the design. Run with `npm run shots`.
const used = { usage: { 'image-resizer': { count: 40, last: 2 }, checksum: { count: 3, last: 1 } }, favourites: ['image-resizer'] }
const shot = (name: string): { path: string } => ({ path: join('screenshots', `${name}.png`) })

test('shell', async () => {
  const r = await launch({}, used)
  const { page } = r
  await resize(r, 1280, 720)
  await page.waitForTimeout(500)
  await page.screenshot(shot('chart'))
  await page.locator('.constellation').nth(1).locator('.zone').hover({ position: { x: 60, y: 120 } })
  await page.waitForTimeout(500)
  await page.screenshot(shot('chart-hover'))
  const photo = join(r.dir, 'harbour at dusk.jpg')
  await sharp('build/icon.png').resize(1600, 1000, { fit: 'contain', background: '#27496b' }).flatten({ background: '#27496b' }).jpeg().toFile(photo)
  await drop(page, [photo])
  await page.locator('.held h2').waitFor()
  await page.mouse.move(5, 5)
  await page.waitForTimeout(300)
  await page.screenshot(shot('chart-held'))
  await page.locator('[data-tool="image-resizer"] .hit').click()
  await page.locator('.ruler.x').waitFor()
  await page.waitForTimeout(300)
  await page.screenshot(shot('resizer'))
  await page.getByRole('button', { name: 'Resize 1 picture' }).click()
  await page.getByText('1 file ready').waitFor()
  await page.waitForTimeout(300)
  await page.screenshot(shot('resizer-done'))
  await page.keyboard.press('Control+k')
  await page.keyboard.type('make smaller')
  await page.waitForTimeout(300)
  await page.screenshot(shot('palette'))
  await r.close()
})

test('list, settings and states', async () => {
  const r = await launch({ homeView: 'list' }, used)
  await resize(r, 1280, 720)
  await r.page.waitForTimeout(300)
  await r.page.screenshot(shot('list'))
  await r.page.locator('[data-tool="checksum"]').first().click()
  await r.page.waitForTimeout(400)
  await r.page.locator('.rail button').nth(1).click()
  await r.page.waitForTimeout(300)
  await r.page.screenshot(shot('checksum-empty-flyout'))
  await r.page.keyboard.press('Control+,')
  await r.page.waitForTimeout(400)
  await r.page.screenshot(shot('settings'))
  await r.close()
})

for (const theme of ['atlas', 'deep-field', 'signal', 'uranohoshi']) test(theme, async () => {
  const r = await launch({ theme }, used)
  await resize(r, 1280, 720)
  await r.page.locator('.constellation').nth(3).locator('.zone').hover({ position: { x: 100, y: 110 } })
  await r.page.waitForTimeout(500)
  await r.page.screenshot(shot(`theme-${theme}`))
  await r.close()
})

test('checksum results and jobs', async () => {
  const r = await launch({ homeView: 'list' }, used)
  await resize(r, 1280, 720)
  await drop(r.page, ['package.json', 'README.md'].map((f) => join(process.cwd(), f)))
  await r.page.locator('[data-tool="checksum"]').first().click()
  await r.page.getByRole('button', { name: 'Check 2 files' }).click()
  await r.page.locator('.hashes').waitFor()
  await r.page.getByLabel('Compare with').fill(await r.page.locator('.hashes dd').nth(2).innerText())
  await r.page.waitForTimeout(300)
  await r.page.screenshot(shot('checksum-done'))
  await r.page.keyboard.press('Control+j')
  await r.page.waitForTimeout(300)
  await r.page.screenshot(shot('jobs'))
  await r.close()
})

test('large and small windows', async () => {
  const r = await launch({}, used)
  await resize(r, 960, 600)
  await r.page.screenshot(shot('chart-small'))
  await resize(r, 1900, 1040)
  await r.page.screenshot(shot('chart-large'))
  await r.close()
})
