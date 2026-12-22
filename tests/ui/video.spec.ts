import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { drop, launch as start, resize, type Running } from './helpers'

const launch = (settings: object = {}): Promise<Running> => start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'])
const ffmpeg = (args: string[]): void => { execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', ...args]) }
const seconds = (p: string): number => Number(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], { encoding: 'utf8' }))
const shot = async (r: Running, name: string): Promise<void> => {
  if (!process.env['ORRERY_SHOTS']) return
  await r.page.waitForTimeout(350)
  await r.page.screenshot({ path: join('screenshots', `${name}.png`) })
}
const picture = 'gradients=s=1280x720:c0=#0b1a3a:c1=#d08a3c:c2=#2d6a7a:n=3:speed=0.02:r=30'

test('trims a video on the timeline, fast and exact', async () => {
  const r = await launch()
  const { page } = r
  await resize(r, 1280, 720)
  const clip = join(r.dir, '港 at dusk 🎬.mp4')
  ffmpeg(['-f', 'lavfi', '-i', `${picture}:d=20`, '-f', 'lavfi', '-i', 'sine=d=20', '-c:v', 'libx264', '-preset', 'veryfast', '-g', '90', '-keyint_min', '90', '-sc_threshold', '0', '-c:a', 'aac', clip])
  await page.locator('[data-tool="video-trimmer"]').first().click()
  await shot(r, 'trimmer-empty')
  await drop(page, [clip])
  await expect(page.locator('.rail-strip img')).toHaveCount(16, { timeout: 20_000 })
  await expect(page.locator('.screen video')).toBeVisible()
  // Drag the start handle to about a quarter of the way.
  const rail = (await page.locator('.rail-strip').boundingBox())!
  const knob = (await page.getByRole('slider', { name: 'Start' }).boundingBox())!
  await page.mouse.move(knob.x + knob.width / 2, knob.y + 20)
  await page.mouse.down()
  await page.mouse.move(rail.x + rail.width * 0.25, knob.y + 20, { steps: 6 })
  await page.mouse.up()
  const began = Number(await page.getByRole('slider', { name: 'Start' }).getAttribute('aria-valuenow'))
  expect(Math.abs(began - 5)).toBeLessThan(0.3)
  await page.getByLabel('Start', { exact: true }).and(page.locator('input')).fill('0:05')
  await page.keyboard.press('Enter')
  await page.getByLabel('End', { exact: true }).and(page.locator('input')).fill('12.5')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Really starts at')).toBeVisible()
  await expect(page.locator('.facts')).toContainText('0:03.00')
  // The keyboard plays only the kept part.
  await page.getByRole('slider', { name: 'Position' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.keyboard.press('Space')
  expect(await page.locator('.screen video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual(4.9)
  // One arrow press moves one thing by one second.
  await page.getByRole('slider', { name: 'End' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('slider', { name: 'End' })).toHaveAttribute('aria-valuenow', '13.5')
  await page.keyboard.press('ArrowLeft')
  await shot(r, 'trimmer')
  await page.getByRole('button', { name: 'Trim video' }).click()
  await expect(page.getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 20_000 })
  expect(Math.abs(seconds(join(r.out, readdirSync(r.out)[0]!)) - 9.5)).toBeLessThan(0.25)
  await page.keyboard.press('Escape')
  await r.close()
})

test('trims a format the window cannot play', async () => {
  const r = await launch()
  const clip = join(r.dir, 'old camera.avi')
  ffmpeg(['-f', 'lavfi', '-i', `${picture}:d=6`, '-c:v', 'mpeg4', '-q:v', '3', clip])
  await r.page.locator('[data-tool="video-trimmer"]').first().click()
  await drop(r.page, [clip])
  await expect(r.page.getByText('no live playback here')).toBeVisible({ timeout: 15_000 })
  await expect(r.page.locator('.screen img')).toBeVisible({ timeout: 15_000 })
  await expect(r.page.locator('.rail-strip img')).toHaveCount(16, { timeout: 20_000 })
  await expect(r.page.getByRole('button', { name: 'Play the part you keep' })).toBeDisabled()
  await r.page.getByText('Exact', { exact: true }).click()
  await r.page.getByLabel('End', { exact: true }).and(r.page.locator('input')).fill('2')
  await r.page.keyboard.press('Enter')
  await shot(r, 'trimmer-still')
  await r.page.getByRole('button', { name: 'Trim video' }).click()
  await expect(r.page.getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 20_000 })
  expect(readdirSync(r.out)).toEqual(['old camera-0.00-0.02.mp4'])
  expect(seconds(join(r.out, 'old camera-0.00-0.02.mp4'))).toBeCloseTo(2, 1)
  await r.close()
})

test('compresses under a size, in a light theme', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  await resize(r, 1280, 720)
  const clip = join(r.dir, 'game clip.mp4')
  ffmpeg(['-f', 'lavfi', '-i', `${picture}:d=12,noise=alls=22:allf=t`, '-f', 'lavfi', '-i', 'sine=d=12', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'aac', clip])
  expect(statSync(clip).size).toBeGreaterThan(10e6)
  await page.locator('[data-tool="video-compress"]').first().click()
  await drop(page, [clip])
  await expect(page.locator('.ledger')).toContainText('Under 10 MB', { timeout: 15_000 })
  await shot(r, 'compress')
  await page.getByText('Other', { exact: true }).click()
  await page.getByLabel('Largest size').fill('3')
  await expect(page.locator('.ledger')).toContainText('Under 3 MB')
  await page.getByRole('button', { name: 'Compress 1 video' }).click()
  await expect(page.getByText(/Studying the picture|Encoding/).first()).toBeVisible({ timeout: 15_000 })
  await shot(r, 'compress-working')
  await expect(page.getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 45_000 })
  const { size } = statSync(join(r.out, 'game clip-3MB.mp4'))
  expect(size).toBeLessThanOrEqual(3e6)
  expect(size).toBeGreaterThan(2.2e6)
  await shot(r, 'compress-done')
  expect(r.problems).toEqual([])
  await r.close()
})
