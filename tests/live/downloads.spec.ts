import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch as start, resize, type Running } from '../ui/helpers'

const launch = (): Promise<Running> => start({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
const probe = (p: string): { format: { duration: string }; streams: { codec_type: string; codec_name: string; width?: number; height?: number }[] } =>
  JSON.parse(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p], { encoding: 'utf8' })) as ReturnType<typeof probe>
const shot = async (r: Running, name: string): Promise<void> => {
  await r.page.waitForTimeout(300)
  await r.page.screenshot({ path: join('screenshots', `${name}.png`) })
}
const paste = async (r: Running, link: string): Promise<void> => {
  await r.page.keyboard.press('Control+k')
  await r.page.getByRole('combobox').fill(link)
  await r.page.keyboard.press('Enter')
}
const row = (r: Running, n = 0) => r.page.locator('.queue > li').nth(n)

test('YouTube: preview, picture and sound joined, and a queue', async () => {
  const r = await launch()
  await resize(r, 1280, 720)
  await paste(r, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ')
  await expect(r.page.locator('.found h2')).toContainText('Big Buck Bunny', { timeout: 40_000 })
  await expect(r.page.locator('.found img')).toHaveJSProperty('complete', true)
  await expect(r.page.getByLabel('Resolution')).toHaveValue('1080')
  await shot(r, 'youtube')
  await r.page.getByLabel('Resolution').selectOption('144')
  await r.page.getByRole('button', { name: 'Download', exact: true }).click()
  await r.page.getByLabel('YouTube link').fill('https://youtu.be/jNQXAC9IVRw')
  await expect(r.page.locator('.found h2')).toHaveText('Me at the zoo', { timeout: 40_000 })
  await r.page.getByText('M4A sound').click()
  await r.page.getByRole('button', { name: 'Download', exact: true }).click()
  await shot(r, 'youtube-queue')
  for (const n of [0, 1]) await expect(row(r, n).getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 90_000 })
  await shot(r, 'youtube-done')
  const files = readdirSync(r.out)
  expect(files.sort()).toEqual(['Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film.mp4', 'Me at the zoo.m4a'])
  const film = probe(join(r.out, files[0]!))
  expect(film.streams.map((s) => s.codec_type).sort()).toEqual(['audio', 'video'])
  expect(film.streams.find((s) => s.codec_type === 'video')).toMatchObject({ height: 144, codec_name: 'h264' })
  expect(Number(film.format.duration)).toBeCloseTo(635, -1)
  const sound = probe(join(r.out, files[1]!))
  expect(sound.streams).toMatchObject([{ codec_name: 'aac' }])
  expect(Number(sound.format.duration)).toBeCloseTo(19, 0)
  expect(r.problems).toEqual([])
  await r.close()
})

test('YouTube: explains private, removed and age-limited videos', async () => {
  const r = await launch()
  await paste(r, 'https://www.youtube.com/watch?v=yZIXLfi8CZQ')
  await expect(r.page.getByRole('heading', { name: 'This video is private.' })).toBeVisible({ timeout: 40_000 })
  await r.page.getByLabel('YouTube link').fill('https://www.youtube.com/watch?v=aaaaaaaaaaa')
  await expect(r.page.getByRole('heading', { name: 'This video is not available.' })).toBeVisible({ timeout: 40_000 })
  await r.page.getByLabel('YouTube link').fill('https://www.youtube.com/watch?v=6kLq3WMV1nU')
  await expect(r.page.getByRole('heading', { name: 'This video has an age limit, so the site wants a sign-in.' })).toBeVisible({ timeout: 40_000 })
  await r.close()
})

test('X: chooses videos from a post with several', async () => {
  const r = await launch()
  await resize(r, 1280, 720)
  await paste(r, 'https://twitter.com/UltimaShadowX/status/1577719286659006464')
  await expect(r.page.locator('.clip')).toHaveCount(4, { timeout: 40_000 })
  await r.page.locator('.clip input').nth(0).uncheck()
  await r.page.locator('.clip input').nth(2).uncheck()
  await shot(r, 'x-choose')
  await r.page.getByRole('button', { name: 'Download 2 videos' }).click()
  await expect(row(r).getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 60_000 })
  await shot(r, 'x-done')
  const files = readdirSync(r.out).sort()
  expect(files).toEqual(['Ultima - Test #2 (2).mp4', 'Ultima - Test #4 (4).mp4'])
  const lengths = files.map((f) => Number(probe(join(r.out, f)).format.duration))
  expect(lengths[0]).toBeCloseTo(2.1, 0)
  expect(lengths[1]).toBeCloseTo(3.7, 0)
  await r.page.getByLabel('X link').fill('https://x.com/jack/status/20')
  await expect(r.page.getByRole('heading', { name: 'There is no video in this post.' })).toBeVisible({ timeout: 40_000 })
  await r.close()
})

test('updates yt-dlp from the official release', async () => {
  const r = await launch()
  // A stand-in that reports no version counts as out of date, which makes the whole update run.
  const bin = join(r.dir, 'profile', 'bin', 'yt-dlp')
  mkdirSync(bin, { recursive: true })
  copyFileSync('C:/Windows/System32/where.exe', join(bin, 'yt-dlp.exe'))
  await r.page.locator('[data-tool="x-downloader"]').first().click()
  await r.page.getByRole('button', { name: 'Update', exact: true }).click()
  await expect(r.page.getByText(/yt-dlp is now \d{4}\./)).toBeVisible({ timeout: 90_000 })
  expect(execFileSync(join(bin, 'yt-dlp.exe'), ['--version'], { encoding: 'utf8' })).toMatch(/^\d{4}\.\d\d\.\d\d/)
  expect(JSON.parse(readFileSync(join(r.dir, 'profile', 'bin', 'versions.json'), 'utf8'))).toHaveProperty('yt-dlp')
  await r.page.getByRole('button', { name: 'Update', exact: true }).click()
  await expect(r.page.getByText('is already the newest')).toBeVisible({ timeout: 30_000 })
  await r.close()
})
