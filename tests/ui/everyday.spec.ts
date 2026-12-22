import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch as start, openWith, resize, shot, type Running } from './helpers'

const launch = async (settings: object = {}): Promise<Running> => {
  const r = await start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'])
  await resize(r, 1280, 720)
  await r.page.evaluate(() => { const w = window as unknown as { copied: string[] }; w.copied = []; navigator.clipboard.writeText = (t) => { w.copied.push(t); return Promise.resolve() } })
  return r
}
const copied = (r: Running): Promise<string | undefined> => r.page.evaluate(() => (window as unknown as { copied: string[] }).copied.at(-1))
const home = (r: Running): Promise<void> => r.page.getByRole('button', { name: 'Orrery, go home' }).click()

test('calculates, remembers names, and draws graphs', async () => {
  const r = await launch()
  const { page } = r
  await openWith(r, 'calculator', [])
  const sum = page.getByLabel('Sum', { exact: true })
  for (const [t, a] of [['speed = 340', '340'], ['speed * 2.5', '850'], ['ans / 100 + 10%', '9.35'], ['2pi*sqrt(1.2/g)', '2.19791125828']] as const) {
    await sum.fill(t)
    await expect(page.locator('.sum-entry output')).toContainText(`= ${a}`)
    await page.keyboard.press('Enter')
  }
  await sum.fill('')
  await page.getByRole('button', { name: '√' }).click()
  await page.getByRole('button', { name: '9', exact: true }).click()
  await page.getByRole('button', { name: ')', exact: true }).click()
  await expect(page.locator('.sum-entry output')).toHaveText('= 3')
  await sum.fill('2 * (3 + ')
  await expect(page.locator('.sum-entry output')).toContainText('missing at the end')
  await sum.fill('sqrt(c)')
  await shot(r, 'calculator')
  await page.getByText('Graph', { exact: true }).click()
  await page.getByLabel('Curve 1').fill('4sin(x)/x')
  await page.getByLabel('Curve 2').fill('tan(x)')
  await page.getByLabel('Curve 3').fill('x^2/8 - 3')
  const room = page.locator('.graph-room')
  const box = (await room.boundingBox())!
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2)
  await expect(page.locator('.readout span')).toHaveCount(3)
  await shot(r, 'calculator-graph')
  await page.mouse.wheel(0, -300)
  await page.mouse.move(box.x + box.width * 0.75, box.y + 40)
  const x = Number((await page.locator('.readout').textContent())!.match(/x = ([\d.]+)/)![1])
  expect(x).toBeGreaterThan(3)
  expect(x).toBeLessThan(5)
  expect(r.problems).toEqual([])
  await r.close()
})

test('converts units, typed or chosen', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  await openWith(r, 'unit-converter', [])
  await page.getByLabel('Ask in words').fill('4.2 light years to parsecs')
  await expect(page.locator('.units .aside')).toContainText('1.28772585 pc')
  await page.keyboard.press('Enter')
  await expect(page.locator('.unit-answer')).toHaveText('1.28772585')
  await shot(r, 'unit-converter')
  await page.getByRole('button', { name: 'Swap' }).click()
  await expect(page.getByLabel('To', { exact: true })).toHaveValue('ly')
  await page.getByRole('radio', { name: 'Temperature' }).click()
  await page.getByLabel('Amount in Fahrenheit').fill('-40')
  await expect(page.locator('.unit-answer')).toHaveText('-40')
  await page.getByRole('button', { name: 'Copy the answer' }).click()
  expect(await copied(r)).toBe('-40 °C')
  expect(r.problems).toEqual([])
  await r.close()
})

test('keeps notes through leaving, closing and coming back', async () => {
  const r = await launch({ theme: 'uranohoshi' })
  const { page } = r
  const dir = join(r.dir, 'profile', 'notes')
  await openWith(r, 'scratchpad', [])
  const pad = page.locator('.text-pane textarea')
  await pad.fill('# Ferry\nBring a cup. 港')
  // Leaving before the short wait is over must not lose the last words.
  await home(r)
  await expect.poll(() => { try { return readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')) } catch { return [] } }).toEqual(['# Ferry\nBring a cup. 港'])
  await openWith(r, 'scratchpad', [])
  await expect(pad).toHaveValue('# Ferry\nBring a cup. 港')
  await page.getByRole('button', { name: 'New note' }).click()
  await pad.fill('Harbour list\n- lamp\n- rope')
  await expect(page.locator('.notes li')).toHaveCount(2)
  await shot(r, 'scratchpad')
  await page.reload()
  await page.locator('.app').waitFor()
  await openWith(r, 'scratchpad', [])
  await expect(page.locator('.notes li')).toHaveCount(2)
  await r.app.evaluate(({ dialog, shell }) => { const g = globalThis as unknown as { binned: string[] }; g.binned = []; dialog.showMessageBox = (() => Promise.resolve({ response: 0, checkboxChecked: false })) as never; shell.trashItem = (p: string) => { g.binned.push(p); return Promise.resolve() } })
  await page.getByRole('button', { name: 'Remove Ferry' }).click()
  await expect(page.locator('.notes li')).toHaveCount(1)
  expect((await r.app.evaluate(() => (globalThis as unknown as { binned: string[] }).binned))[0]).toMatch(/notes\\[0-9a-f-]{36}\.md$/)
  expect(r.problems).toEqual([])
  await r.close()
})

test('works with colours, from typing and from a picture', async () => {
  const r = await launch()
  const { page } = r
  await openWith(r, 'colour-lab', [])
  await page.getByLabel('Colour', { exact: true }).fill('hsl(39 67% 55%)')
  await expect(page.locator('.facts')).toContainText('#D9A33F')
  await shot(r, 'colour-lab')
  await page.getByLabel('Colour behind the text').fill('#e8d9b0')
  await expect(page.locator('.passes')).toContainText('Too faint')
  await page.getByRole('button', { name: /^Fix it/ }).click()
  await expect(page.locator('.passes li').first()).toContainText('Passes')
  const picture = join(r.dir, '港 dusk.png')
  writeFileSync(picture, await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="300" fill="#d08a3c"/><rect y="300" width="800" height="200" fill="#16315a"/><circle cx="560" cy="190" r="70" fill="#fff0c0"/></svg>')).png().toBuffer())
  await openWith(r, 'colour-lab', [picture])
  await expect(page.locator('.bands button')).toHaveCount(3, { timeout: 10_000 })
  await expect(page.locator('.bands button').first()).toHaveAttribute('title', /#D08A3C|#CF8A3C|#D08A3D/)
  await shot(r, 'colour-lab-picture')
  await page.locator('.bands button').nth(1).click()
  await expect(page.getByLabel('Colour', { exact: true })).toHaveValue(/^#1[67]3[12]5[9AB]$/)
  // The real picker needs a person's click on the screen, so only what follows it is tried.
  await page.evaluate(() => { (window as unknown as { EyeDropper: unknown }).EyeDropper = class { open = () => Promise.resolve({ sRGBHex: 'rgb(18, 52, 86)' }) } })
  await page.getByRole('button', { name: 'Pick from the screen' }).click()
  await expect(page.getByLabel('Colour', { exact: true })).toHaveValue('#123456')
  await expect(page.getByText('Picked from the screen')).toBeVisible()
  expect(r.problems).toEqual([])
  await r.close()
})
