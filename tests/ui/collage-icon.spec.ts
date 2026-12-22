import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, openWith, ready, resize, shot } from './helpers'

const SKIES = [['#22395c', '#e2935c'], ['#5b7fa6', '#e8dcc0'], ['#142238', '#506a86'], ['#7b4a5b', '#f0b777'], ['#2f6b6b', '#d7e3c8'], ['#3a2f55', '#c86f6a']]
test('lays out a collage', async () => {
  const r = await launch({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const files: string[] = []
  for (const [i, [a, b]] of SKIES.entries()) {
    const [w, h] = [[1200, 800], [800, 1200], [1600, 900], [1000, 1000], [900, 1200], [1500, 800]][i]!
    const f = join(r.dir, `景色 ${i + 1}.jpg`)
    await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w! * (0.25 + i * 0.1)}" cy="${h! * 0.4}" r="${h! * 0.09}" fill="#fbecc8"/><path d="M0 ${h} L${w! * 0.3} ${h! * 0.55} L${w! * 0.55} ${h! * 0.8} L${w! * 0.8} ${h! * 0.5} L${w} ${h! * 0.75} V${h}Z" fill="${a}"/></svg>`)).jpeg().toFile(f)
    files.push(f)
  }
  await openWith(r, 'collage-maker', files)
  const tiles = page.locator('.collage button')
  await expect(tiles).toHaveCount(6)
  await expect(tiles.locator('img')).toHaveCount(6)
  await page.waitForTimeout(400)
  const from = (await tiles.nth(0).boundingBox())!
  const to = (await tiles.nth(3).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(tiles.nth(3)).toHaveAttribute('data-path', files[0]!)
  await shot(r, 'collage-maker')
  await page.getByLabel('Layout').selectOption('feature')
  await page.getByLabel('Shape').selectOption('16:9')
  await shot(r, 'collage-feature')
  await page.getByRole('button', { name: 'Save the collage' }).click()
  await ready(r, 1)
  expect(readdirSync(r.out)).toEqual(['景色 4-collage.jpg'])
  const m = await sharp(join(r.out, '景色 4-collage.jpg')).metadata()
  expect([m.width, m.height]).toEqual([2400, 1350])
  expect(r.problems).toEqual([])
  await r.close()
})

test('makes a favicon set', async () => {
  const r = await launch({ homeView: 'list', theme: 'atlas' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const f = join(r.dir, '星 mark.png')
  await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><circle cx="450" cy="450" r="300" fill="none" stroke="#e9c06a" stroke-width="60"/><path d="M450 90 520 380 810 450 520 520 450 810 380 520 90 450 380 380Z" fill="#f7ecd2"/></svg>')).png().toFile(f)
  await openWith(r, 'icon-maker', [f])
  await page.getByText('Colour behind it').click()
  await page.getByLabel('Name of the site').fill('Harbour log')
  await expect(page.locator('.icon-bench')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 })
  await shot(r, 'icon-maker')
  await page.getByRole('button', { name: 'Make the favicon set' }).click()
  await ready(r, 9)
  await shot(r, 'icon-maker-done')
  expect(readdirSync(join(r.out, '星 mark favicon'))).toHaveLength(9)
  expect(r.problems).toEqual([])
  await r.close()
})
