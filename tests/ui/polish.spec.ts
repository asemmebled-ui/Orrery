import { _electron, expect, test, type Page } from '@playwright/test'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { drop, launch as start, openWith, ready, resize, shot, type Running } from './helpers'

const EXE = process.env['ORRERY_EXE']
const launch = async (settings: object = {}): Promise<Running> => { const r = await start({ homeView: 'list', ...settings }, {}, EXE); await resize(r, 1280, 720); return r }
const envFor = (r: Running): Record<string, string> => { const env = { ...process.env, ORRERY_PROFILE: join(r.dir, 'profile') } as Record<string, string>; delete env['ELECTRON_RUN_AS_NODE']; return env }
/** Closes Orrery and starts it again with the same profile. */
async function again(r: Running): Promise<Page> {
  await r.app.close()
  r.app = await _electron.launch(EXE ? { executablePath: EXE, args: [], env: envFor(r) } : { args: ['.'], env: envFor(r) })
  r.page = await r.app.firstWindow()
  r.page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') r.problems.push(m.text()) })
  await r.page.locator('.app').waitFor()
  return r.page
}
const picture = async (r: Running, name: string): Promise<string> => { const p = join(r.dir, name); await sharp({ create: { width: 800, height: 500, channels: 3, background: '#c98a3c' } }).jpeg().toFile(p); return p }
const video = (r: Running, name: string): string => { const p = join(r.dir, name); execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=6', '-f', 'lavfi', '-i', 'sine=330:d=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', p]); return p }

test('runs an earlier job again after a restart, and keeps presets', async () => {
  const r = await launch()
  const src = await picture(r, '港 dusk 🌅.jpg')
  await openWith(r, 'image-resizer', [src])
  await r.page.getByLabel('Width').fill('320')
  await r.page.getByRole('button', { name: 'Save these settings' }).click()
  await r.page.getByLabel('Preset name').fill('Tiny 港')
  await r.page.keyboard.press('Enter')
  await expect(r.page.getByRole('button', { name: 'Tiny 港', exact: true })).toBeVisible()
  await r.page.getByRole('button', { name: 'Resize 1 picture' }).click()
  await ready(r, 1)
  expect(readdirSync(r.out)).toHaveLength(1)

  let page = await again(r)
  await page.getByRole('button', { name: /^Jobs/ }).click()
  const earlier = page.getByRole('list', { name: 'Earlier' })
  await expect(earlier.getByRole('listitem')).toHaveCount(1)
  await shot(r, 'jobs-earlier')
  await earlier.getByRole('button', { name: 'Run again' }).click()
  // The name is reserved with an empty file first, so wait for the finished one.
  await expect.poll(() => { const all = readdirSync(r.out).map((n) => readFileSync(join(r.out, n))); return all.length === 2 && all[0]!.length > 0 && all[0]!.equals(all[1]!) }).toBe(true)

  // A file that has gone is explained, not run.
  page = await again(r)
  renameSync(src, `${src}.moved`)
  await page.getByRole('button', { name: /^Jobs/ }).click()
  await page.getByRole('list', { name: 'Earlier' }).getByRole('button', { name: 'Run again' }).first().click()
  await expect(page.getByText(/no longer where it was/)).toBeVisible()
  await page.getByRole('button', { name: 'Forget these' }).click()
  await expect(page.getByRole('list', { name: 'Earlier' })).toBeHidden()
  expect(existsSync(join(r.dir, 'profile', 'history.json'))).toBe(false)
  await page.keyboard.press('Escape')

  renameSync(`${src}.moved`, src)
  await openWith(r, 'image-resizer', [src])
  await page.getByRole('button', { name: 'Tiny 港', exact: true }).click()
  await expect(page.getByLabel('Width')).toHaveValue('320')
  expect(r.problems).toEqual([])
  await r.close()
})

test('a preset brings its settings back in the tools that gained them', async () => {
  const r = await launch()
  const { page } = r
  const save = async (name: string): Promise<void> => {
    await page.getByRole('button', { name: 'Save these settings' }).click()
    await page.getByLabel('Preset name').fill(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
  await openWith(r, 'password-generator', [])
  await page.getByText('Characters', { exact: true }).click()
  await page.getByLabel('Length').first().fill('33')
  await save('Bank')
  await page.getByText('Words', { exact: true }).first().click()
  await page.getByRole('button', { name: 'Bank', exact: true }).click()
  await expect.poll(async () => (await page.locator('.secrets li .mono').first().textContent())?.length).toBe(33)

  await openWith(r, 'gif-maker', [video(r, 'clip 港.mp4')])
  await page.getByLabel('Width').fill('200')
  await page.getByText('Flat', { exact: true }).click()
  await save('Small and flat')
  await page.getByLabel('Width').fill('320')
  await page.getByText('Smooth', { exact: true }).click()
  await page.getByRole('button', { name: 'Small and flat', exact: true }).click()
  await expect(page.getByLabel('Width')).toHaveValue('200')
  await expect(page.locator('.ledger')).toContainText('200 × 113')

  // The browser used for signing in is a choice for one moment, never a saved one.
  await openWith(r, 'youtube-downloader', [])
  await save('Music')
  const saved = JSON.parse(readFileSync(join(r.dir, 'profile', 'orrery.json'), 'utf8')) as { presets: Record<string, { options: object }[]> }
  expect(Object.keys(saved.presets['youtube-downloader']![0]!.options).sort()).toEqual(['cover', 'kind', 'limit'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('passes a video on from trim to GIF to checksums', async () => {
  const r = await launch()
  const { page } = r
  await openWith(r, 'video-trimmer', [video(r, '港 sea.mp4')])
  await page.getByLabel('End', { exact: true }).and(page.locator('input')).fill('2')
  await page.keyboard.press('Enter')
  await page.locator('.btn.primary').click()
  await ready(r, 1)
  await page.getByRole('button', { name: 'Send to…' }).click()
  await page.locator('.menu li').getByRole('button', { name: 'GIF maker' }).click()
  await page.getByRole('button', { name: 'Make the GIF' }).click()
  await ready(r, 1)
  await page.getByRole('button', { name: 'Send to…' }).click()
  await shot(r, 'send-to')
  await page.locator('.menu li').getByRole('button', { name: 'Checksums' }).click()
  await page.getByRole('button', { name: 'Check 1 file' }).click()
  await expect(page.locator('.stage')).toContainText(/[0-9a-f]{64}/)
  expect(readdirSync(r.out).map((n) => n.split('.').at(-1)).sort()).toEqual(['gif', 'mp4'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('files from Explorer arrive together, and the second copy ends', async () => {
  const r = await launch()
  const { page } = r
  const names = ['港 one.jpg', 'two & 100%.jpg', "it's three.jpg"]
  const paths = await Promise.all(names.map((n) => picture(r, n)))
  await openWith(r, 'calculator', [])
  const electron = EXE ?? (createRequire(import.meta.url)('electron') as string)
  // Explorer starts one program for each selected file.
  await Promise.all(paths.map((p) => promisify(execFile)(electron, [...(EXE ? [] : ['.']), '--open', p], { env: envFor(r), timeout: 20_000 })))
  await expect(page.locator('.filter')).toContainText('3 files')
  await shot(r, 'explorer-files')
  await page.locator('[data-tool="image-compressor"]').first().click()
  await expect(page.locator('.strip .item')).toHaveCount(3)
  await drop(page, [])
  expect(r.problems).toEqual([])
  await r.close()
})
