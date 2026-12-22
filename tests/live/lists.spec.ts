import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch as start, resize, type Running } from '../ui/helpers'

const launch = (settings: object = {}): Promise<Running> => start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'])
interface About { format: { duration: string; tags?: Record<string, string> }; streams: { codec_type: string; codec_name: string; width?: number; height?: number }[] }
const probe = (p: string): About => JSON.parse(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p], { encoding: 'utf8' })) as About
const shot = async (r: Running, name: string): Promise<void> => { await r.page.waitForTimeout(300); await r.page.screenshot({ path: join('screenshots', `${name}.png`) }) }
const open = (r: Running, id: string): Promise<void> => r.page.locator(`[data-tool="${id}"]`).first().click()
const finished = (r: Running, n = 0) => expect(r.page.locator('.queue > li').nth(n).getByRole('button', { name: 'Show in folder' })).toBeVisible({ timeout: 90_000 })

test('any site: TikTok and a Twitch clip', async () => {
  const r = await launch({ theme: 'atlas' })
  await resize(r, 1280, 720)
  await open(r, 'universal-downloader')
  await r.page.getByLabel('Link', { exact: true }).fill('https://www.tiktok.com/@scout2015/video/6718335390845095173')
  await expect(r.page.locator('.found h2')).toContainText('Scramble', { timeout: 40_000 })
  await shot(r, 'universal')
  await r.page.getByRole('button', { name: 'Download', exact: true }).click()
  await r.page.getByLabel('Link', { exact: true }).fill('https://clips.twitch.tv/FaintLightGullWholeWheat')
  await expect(r.page.locator('.found h2')).toContainText('EA Play', { timeout: 40_000 })
  await r.page.getByRole('button', { name: 'Download', exact: true }).click()
  await finished(r, 0)
  await finished(r, 1)
  const lengths = readdirSync(r.out).map((f) => { const a = probe(join(r.out, f)); expect(a.streams.map((s) => s.codec_type).sort()).toEqual(['audio', 'video']); return Number(a.format.duration) }).sort((a, b) => a - b)
  expect(lengths[0]).toBeCloseTo(10, -1)
  expect(lengths[1]).toBeCloseTo(32, -1)
  expect(r.problems).toEqual([])
  await r.close()
})

test('audio grabber: a song with my own title and a cover', async () => {
  const r = await launch()
  await resize(r, 1280, 720)
  await open(r, 'audio-grabber')
  await r.page.getByLabel('Link', { exact: true }).fill('https://soundcloud.com/ethmusic/lostin-powers-she-so-heavy')
  await expect(r.page.locator('.found h2')).toContainText('Lostin Powers', { timeout: 40_000 })
  await r.page.getByLabel('Title').fill('She so heavy: 重い')
  await shot(r, 'audio-grabber')
  await r.page.getByRole('button', { name: 'Download', exact: true }).click()
  await finished(r)
  const [name] = readdirSync(r.out)
  const a = probe(join(r.out, name!))
  expect(a.format.tags?.['title']).toBe('She so heavy: 重い')
  expect(Number(a.format.duration)).toBeCloseTo(143, -1)
  const cover = a.streams.find((s) => s.codec_type === 'video')!
  expect(cover.width).toBe(cover.height)
  expect(r.problems).toEqual([])
  await r.close()
})

test('playlist: pick two, then one video\'s subtitles and thumbnail', async () => {
  const r = await launch()
  await resize(r, 1280, 720)
  await open(r, 'playlist-downloader')
  await r.page.getByLabel('Link', { exact: true }).fill('https://www.youtube.com/playlist?list=PLBCF2DAC6FFB574DE')
  await expect(r.page.locator('.listing h2')).toHaveText('Google Search Stories', { timeout: 40_000 })
  await expect(r.page.locator('.listing .art img').first()).toBeVisible({ timeout: 20_000 })
  await r.page.getByRole('button', { name: 'None', exact: true }).click()
  await r.page.locator('.listing li input').nth(0).check()
  await r.page.locator('.listing li input').nth(2).check()
  await r.page.getByText('Sound', { exact: true }).click()
  await r.page.getByText('M4A', { exact: true }).click()
  await shot(r, 'playlist')
  await r.page.getByRole('button', { name: 'Save 2 items' }).click()
  await finished(r)
  await shot(r, 'playlist-done')
  const folder = join(r.out, 'Google Search Stories')
  const songs = readdirSync(folder).sort()
  expect(songs).toEqual(['1 Andrew Willis, Skatepark Engineer.m4a', '3 Mark Lesek_ A New_Old Prosthetic.m4a'])
  expect(Number(probe(join(folder, songs[0]!)).format.duration)).toBeCloseTo(90, -1)

  await r.page.getByLabel('Link', { exact: true }).fill('https://www.youtube.com/watch?v=jNQXAC9IVRw')
  await expect(r.page.locator('.listing h2')).toHaveText('Me at the zoo', { timeout: 40_000 })
  await r.page.getByText('Extras only').click()
  await r.page.getByRole('checkbox', { name: /^Subtitles/ }).click()
  await r.page.getByRole('checkbox', { name: /^Thumbnails/ }).click()
  await expect(r.page.getByLabel('Language')).toContainText('English', { timeout: 40_000 })
  await shot(r, 'playlist-extras')
  await r.page.getByRole('button', { name: 'Save', exact: true }).click()
  await finished(r)
  const extras = readdirSync(r.out).filter((f) => f.startsWith('Me at')).sort()
  expect(extras.map((f) => f.split('.').at(-1))).toEqual(['srt', 'jpg'])
  expect(readFileSync(join(r.out, extras.find((f) => f.endsWith('.srt'))!), 'utf8')).toMatch(/elephants/i)
  expect((await sharp(join(r.out, extras.find((f) => f.endsWith('.jpg'))!)).metadata()).width).toBeGreaterThan(300)
  expect(r.problems).toEqual([])
  await r.close()
})
