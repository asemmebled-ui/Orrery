import { expect, test } from '@playwright/test'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, openWith, ready, resize, shot, type Running } from './helpers'

const CACHE = 'resources/models'
const need = (id: string): void => { test.skip(!existsSync(join(CACHE, `${id}.part`)), 'The model is not in resources/models. Run "npm run setup:models" first.') }
const bring = (r: Running, id: string): void => { mkdirSync(join(r.dir, 'profile/models'), { recursive: true }); copyFileSync(join(CACHE, `${id}.part`), join(r.dir, `profile/models/${id}.part`)) }

/** A ringed brass globe on a desk. */
const globe = (w: number, h: number): Promise<Buffer> => sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800"><defs><radialGradient id="b" cx=".36" cy=".3"><stop stop-color="#ffe9b0"/><stop offset=".45" stop-color="#c98a32"/><stop offset="1" stop-color="#4a2a0c"/></radialGradient><linearGradient id="w" x2="1" y2="1"><stop stop-color="#7f97a4"/><stop offset="1" stop-color="#445a68"/></linearGradient><linearGradient id="r" x2="1"><stop stop-color="#f3d58d"/><stop offset=".5" stop-color="#8d5d1e"/><stop offset="1" stop-color="#e9c06a"/></linearGradient><filter id="s"><feGaussianBlur stdDeviation="16"/></filter></defs><rect width="1200" height="590" fill="url(#w)"/><rect y="590" width="1200" height="210" fill="#5b4230"/><g fill="#4f6775"><rect x="90" y="120" width="120" height="330"/><rect x="230" y="170" width="70" height="280"/><rect x="930" y="90" width="160" height="360"/></g><ellipse cx="620" cy="700" rx="210" ry="26" opacity=".55" filter="url(#s)"/><path d="M560 560h80l46 134H514z" fill="#7a4d18"/><circle cx="600" cy="370" r="210" fill="url(#b)"/><path d="M480 300q60-50 120-20t110-30M430 400q90 40 160 0t170 20" fill="none" stroke="#5f3a10" stroke-width="7" opacity=".7"/><ellipse cx="600" cy="370" rx="300" ry="58" fill="none" stroke="url(#r)" stroke-width="22" transform="rotate(-18 600 370)" stroke-dasharray="1010 260" stroke-dashoffset="-20"/></svg>')).resize(w, h).jpeg({ quality: 95 }).toBuffer()

test('fetches the model, cuts out a subject and shows the space it uses', async () => {
  need('cutout')
  test.setTimeout(120_000)
  const r = await launch({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const file = join(r.dir, '地球儀 globe.jpg')
  await sharp(await globe(1200, 800)).toFile(file)
  await openWith(r, 'background-remover', [file])
  await expect(page.getByText('One download, then it works offline')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fetch the model, 224 MB' })).toBeEnabled()
  await shot(r, 'background-remover-first')
  bring(r, 'cutout')
  await page.getByRole('button', { name: 'Fetch the model, 224 MB' }).click()
  await expect(page.getByRole('button', { name: 'Show the original' })).toBeVisible({ timeout: 75_000 })
  await page.getByText('Crop to the subject').click()
  await expect(page.locator('.crop-mark')).toBeVisible()
  await shot(r, 'background-remover')
  await page.getByRole('button', { name: 'Save the cutout' }).click()
  // The preview already did the work, so this is quick.
  await expect(page.getByRole('heading', { name: '1 file ready', exact: true })).toBeVisible({ timeout: 8000 })
  const out = join(r.out, readdirSync(r.out)[0]!)
  const m = await sharp(out).metadata()
  expect(m.hasAlpha && m.width > 480 && m.width < 700).toBe(true)

  await page.keyboard.press('Control+,')
  const row = page.locator('.setting-row', { hasText: 'BiRefNet lite' })
  await expect(row).toContainText('224 MB')
  await row.scrollIntoViewIfNeeded()
  await shot(r, 'settings-models')
  // Stand-ins, so the test puts nothing in the real Recycle Bin.
  await r.app.evaluate(({ dialog, shell }) => {
    const g = globalThis as unknown as { binned: string[]; asked: string[] }
    g.binned = []; g.asked = []
    dialog.showMessageBox = ((_: unknown, o: { detail: string }) => { g.asked.push(o.detail); return Promise.resolve({ response: g.asked.length === 1 ? 1 : 0, checkboxChecked: false }) }) as never
    shell.trashItem = (p: string) => { g.binned.push(p); return Promise.resolve() }
  })
  const seen = (): Promise<{ binned: string[]; asked: string[] }> => r.app.evaluate(() => { const g = globalThis as unknown as { binned: string[]; asked: string[] }; return { binned: g.binned, asked: g.asked } })
  await row.getByRole('button', { name: 'Remove BiRefNet lite' }).click()
  await expect.poll(async () => (await seen()).asked.length).toBe(1)
  expect((await seen()).binned).toEqual([])
  await row.getByRole('button', { name: 'Remove BiRefNet lite' }).click()
  await expect.poll(async () => (await seen()).binned.length).toBe(1)
  const { binned, asked } = await seen()
  expect(binned[0]!.endsWith('models\\cutout')).toBe(true)
  expect(asked[1]).toContain(binned[0]!)
  expect(r.problems).toEqual([])
  await r.close()
})

test('enlarges a picture and compares it', async () => {
  need('upscale')
  test.setTimeout(120_000)
  const r = await launch({ homeView: 'list', theme: 'atlas' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const file = join(r.dir, '地球儀 small.jpg')
  await sharp(await globe(600, 400)).toFile(file)
  bring(r, 'upscale')
  await openWith(r, 'image-upscaler', [file])
  await page.getByRole('button', { name: 'Set up the model' }).click()
  await expect(page.locator('.divide')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.ledger')).toContainText('1200 × 800')
  const finder = page.locator('.finder')
  const b = (await finder.boundingBox())!
  await page.mouse.click(b.x + b.width * 0.62, b.y + b.height * 0.35)
  await expect(page.locator('.ledger')).toContainText('A part of it, enlarged', { timeout: 30_000 })
  await shot(r, 'image-upscaler')
  await page.getByRole('button', { name: 'Enlarge 2×' }).click()
  await ready(r, 1)
  expect(await sharp(join(r.out, '地球儀 small-2x.png')).metadata()).toMatchObject({ width: 1200, height: 800 })
  expect(r.problems).toEqual([])
  await r.close()
})
