import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { drop, launch as start, openWith, ready, resize, shot, type Running } from './helpers'

const launch = async (settings: object = {}): Promise<Running> => { const r = await start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE']); await resize(r, 1280, 720); return r }
const ffmpeg = (args: string[]): void => void execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', ...args])
interface Look { format: { duration: string }; streams: { codec_name: string; codec_type: string; width?: number; height?: number }[] }
const look = (p: string): Look => JSON.parse(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p], { encoding: 'utf8' })) as Look
const made = (r: Running): string => join(r.out, readdirSync(r.out)[0]!)
/** Dusk over a harbour: a drifting sky, a low sun and a dark sea. */
const DUSK = (size = '1280x720', d = 8): string => { const [w, h] = size.split('x').map(Number) as [number, number]; return `gradients=s=${size}:c0=#16315a:c1=#d08a3c:c2=#e8c27a:n=3:x0=0:y0=0:x1=0:y1=${h}:speed=0.004:r=30:d=${d},drawbox=x=${Math.round(w * 0.6)}:y=${Math.round(h * 0.42)}:w=${Math.round(h * 0.14)}:h=${Math.round(h * 0.14)}:c=#fff0c0:t=fill,drawbox=x=0:y=${Math.round(h * 0.7)}:w=${w}:h=${Math.round(h * 0.3)}:c=#0e2238:t=fill,drawbox=x=${Math.round(w * 0.2)}:y=${Math.round(h * 0.64)}:w=${Math.round(w * 0.12)}:h=${Math.round(h * 0.07)}:c=#c9a35a:t=fill` }
const video = (r: Running, name: string, size?: string, d = 8, hz = 330): string => {
  const p = join(r.dir, name)
  ffmpeg(['-f', 'lavfi', '-i', DUSK(size, d), '-f', 'lavfi', '-i', `sine=${hz}:d=${d}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', p])
  return p
}
/** A voice-like sound: bursts with gaps. */
const voice = (r: Running, name: string, loud: number): string => { const p = join(r.dir, name); ffmpeg(['-f', 'lavfi', '-i', `anoisesrc=c=pink:a=${loud}:d=14:seed=3`, '-af', "volume='abs(sin(t*2.3)*sin(t*0.7+1))+0.05':eval=frame", p]); return p }

test('converts, copying what fits', async () => {
  const r = await launch()
  await openWith(r, 'video-converter', [video(r, '港 dusk 🌅.mp4')])
  await expect(r.page.locator('.ledger')).toContainText('H.264, copied as it is')
  await expect(r.page.getByRole('button', { name: 'Convert 1 video' })).toBeDisabled()
  await r.page.getByText('WebM', { exact: true }).click()
  await expect(r.page.locator('.ledger')).toContainText('H.264 to VP9')
  await r.page.getByText('MKV', { exact: true }).click()
  await expect(r.page.getByRole('slider', { name: 'Position' })).toBeVisible()
  await r.page.getByRole('slider', { name: 'Position' }).fill('4')
  await expect.poll(() => r.page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(4, 0)
  await shot(r, 'video-converter')
  await r.page.getByRole('button', { name: 'Convert 1 video' }).click()
  await ready(r, 1)
  expect(look(made(r)).streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('makes a GIF of a cropped part', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  await openWith(r, 'gif-maker', [video(r, 'boat.mp4')])
  await expect(page.locator('.rail-strip img')).toHaveCount(16, { timeout: 20_000 })
  await page.getByLabel('Crop', { exact: true }).selectOption('1:1')
  await expect(page.locator('.crop')).toBeVisible()
  const [rail, panel] = [(await page.locator('.rail-strip').boundingBox())!, (await page.locator('.panel').boundingBox())!]
  expect(rail.x + rail.width).toBeLessThan(panel.x)
  await shot(r, 'gif-maker')
  await page.getByLabel('End', { exact: true }).and(page.locator('input')).fill('2')
  await page.keyboard.press('Enter')
  await page.getByLabel('Width').fill('240')
  await page.getByText('GIF', { exact: true }).click()
  await expect(page.locator('.gif-view img')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.ledger')).toContainText('240 × 240')
  await expect(page.locator('.ledger')).toContainText(/\d+ KB|\d MB/)
  await shot(r, 'gif-maker-result')
  await page.getByRole('button', { name: 'Make the GIF' }).click()
  await ready(r, 1)
  const a = look(made(r))
  expect(a.streams[0]).toMatchObject({ codec_name: 'gif', width: 240, height: 240 })
  expect(Number(a.format.duration)).toBeCloseTo(2, 1)
  expect(r.problems).toEqual([])
  await r.close()
})

test('crops, turns and slows a video, as the preview shows', async () => {
  const r = await launch()
  const { page } = r
  await openWith(r, 'video-transform', [video(r, 'boat.mp4', '1280x720', 4)])
  await expect(page.getByRole('button', { name: 'Save the video' })).toBeDisabled()
  await page.getByLabel('Crop', { exact: true }).selectOption('9:16')
  await page.locator('.crop').focus()
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight')
  await page.getByLabel('Size', { exact: true }).selectOption('360')
  await page.getByLabel('Speed').fill('-1')
  await expect(page.locator('.ledger')).toContainText('0:08.0')
  await expect(page.locator('.ledger')).toContainText('360 × 640')
  await shot(r, 'video-transform')
  await page.getByRole('button', { name: 'Turn right' }).click()
  const box = (await page.locator('.picture-box').boundingBox())!
  expect(box.height / box.width).toBeCloseTo(16 / 9, 1)
  await shot(r, 'video-transform-turned')
  await page.getByRole('button', { name: 'Save the video' }).click()
  await ready(r, 1)
  const a = look(made(r))
  expect(a.streams[0]).toMatchObject({ width: 360, height: 640 })
  expect(Number(a.format.duration)).toBeCloseTo(8, 0)
  expect(r.problems).toEqual([])
  await r.close()
})

test('joins clips in a chosen order', async () => {
  const r = await launch({ theme: 'uranohoshi' })
  const { page } = r
  await openWith(r, 'video-join', [video(r, '1 morning.mp4', '640x360', 2), video(r, '2 noon.mp4', '640x360', 3), video(r, '3 tall.mp4', '360x640', 2)])
  await expect(page.locator('.sort-grid .shot').nth(2)).toHaveAttribute('src', /.+/, { timeout: 20_000 })
  await expect(page.locator('.facts')).toContainText('0:07.0')
  await page.getByRole('button', { name: /^3, 3 tall.mp4/ }).focus()
  await page.keyboard.press('Control+ArrowLeft')
  await expect(page.locator('.sort-grid .caption .truncate').nth(1)).toContainText('3 tall.mp4')
  await shot(r, 'video-join')
  await page.getByRole('button', { name: 'Remove 2, 3 tall.mp4' }).click()
  await expect(page.getByText('Join them as they are')).toBeVisible()
  await page.getByRole('button', { name: 'Join 2 clips' }).click()
  await ready(r, 1)
  expect(Number(look(made(r)).format.duration)).toBeCloseTo(5, 0)
  expect(r.problems).toEqual([])
  await r.close()
})

test('takes sound out, and puts new sound in', async () => {
  const r = await launch()
  const { page } = r
  const song = join(r.dir, '海の歌 song.mp3')
  ffmpeg(['-f', 'lavfi', '-i', 'sine=700:d=3', song])
  await openWith(r, 'video-audio', [video(r, 'boat.mp4', '1280x720', 6)])
  await expect(page.locator('.ledger')).toContainText('AAC')
  await page.getByRole('button', { name: 'Take the sound out' }).click()
  await ready(r, 1)
  expect(look(join(r.out, 'boat.m4a')).streams.map((s) => s.codec_name)).toEqual(['aac'])
  await page.getByRole('button', { name: 'Back to settings' }).click()
  await page.getByText('Replace', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save with the new sound' })).toBeDisabled()
  await r.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [p] })) as never }, song)
  await page.getByRole('button', { name: 'Choose', exact: true }).click()
  await expect(page.getByText('It ends before the video does.')).toBeVisible()
  await page.getByText("Keep the video's own sound too").click()
  await shot(r, 'video-audio')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.2)
  const apart = await page.evaluate(() => Math.abs(document.querySelector('audio')!.currentTime - document.querySelector('video')!.currentTime))
  expect(apart).toBeLessThan(0.35)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Save with the new sound' }).click()
  await ready(r, 1)
  expect(look(join(r.out, 'boat-new sound.mp4')).streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('adds subtitles as a track, and burns them in as shown', async () => {
  const r = await launch()
  const { page } = r
  const words = join(r.dir, '字幕.srt')
  writeFileSync(words, '1\n00:00:01,000 --> 00:00:03,000\nThe last ferry leaves at dusk.\n港の夕方\n\n2\n00:00:04,000 --> 00:00:06,000\nWe will take the early one.\n')
  await openWith(r, 'video-subtitles', [video(r, 'ferry.mp4')])
  await expect(page.getByText('Now add the subtitles')).toBeVisible()
  await drop(page, [words])
  await expect(page.locator('.ledger')).toContainText('0:01.0')
  await page.getByRole('button', { name: 'Next line' }).click()
  await expect(page.locator('.said')).toContainText('The last ferry leaves at dusk.')
  await page.getByRole('button', { name: 'Add the subtitles' }).click()
  await ready(r, 1)
  expect(look(made(r)).streams.map((s) => s.codec_name)).toEqual(['h264', 'aac', 'mov_text'])
  await page.getByRole('button', { name: 'Back to settings' }).click()
  await page.getByText('Burned in').click()
  await page.getByRole('slider', { name: 'Size' }).fill('8')
  await shot(r, 'video-subtitles')
  await page.getByRole('button', { name: 'Burn in the subtitles' }).click()
  await ready(r, 1)
  const burned = join(r.out, 'ferry-subtitled (2).mp4')
  expect(look(burned).streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
  // Kept beside the screenshot, to compare the preview with the result by eye.
  if (process.env['ORRERY_SHOTS']) ffmpeg(['-ss', '1.5', '-i', burned, '-frames:v', '1', '-update', '1', '-y', 'test-results/burned.png'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('converts and trims sound on its waveform', async () => {
  const r = await launch()
  const { page } = r
  await openWith(r, 'audio-converter', [voice(r, '夕方 talk 🎙.wav', 0.5)])
  await expect(page.locator('.waveform canvas')).toBeVisible()
  await expect(page.locator('.ledger')).toContainText('0:14.0')
  await page.getByLabel('Start', { exact: true }).and(page.locator('input')).fill('2')
  await page.keyboard.press('Enter')
  await page.getByLabel('End', { exact: true }).and(page.locator('input')).fill('0:10.5')
  await page.keyboard.press('Enter')
  await expect(page.locator('.ledger')).toContainText('0:08.5')
  const lit = (): Promise<number> => page.locator('.waveform canvas').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (d.length / 4) })
  await expect.poll(lit, { timeout: 10_000, intervals: [1000] }).toBeGreaterThan(0.05)
  await shot(r, 'audio-converter')
  await page.getByRole('button', { name: 'Save this part' }).click()
  await ready(r, 1)
  const a = look(made(r))
  expect(a.streams[0]!.codec_name).toBe('mp3')
  expect(Number(a.format.duration)).toBeCloseTo(8.5, 1)
  expect(r.problems.filter((p) => !/willReadFrequently/.test(p))).toEqual([])
  await r.close()
})

test('brings several files to one level', async () => {
  const r = await launch({ theme: 'signal' })
  const { page } = r
  await openWith(r, 'volume-normaliser', [voice(r, 'far away.wav', 0.08), voice(r, 'close up.flac', 0.9), video(r, 'boat.mp4', '640x360', 5)])
  await expect(page.locator('.levels .mono').nth(2)).toContainText('LUFS', { timeout: 20_000 })
  await page.getByRole('button', { name: 'far away.wav', exact: true }).click()
  await expect(page.getByText(/It will be turned up by/)).toBeVisible({ timeout: 10_000 })
  await page.getByText('Speech', { exact: true }).click()
  await expect(page.locator('.levels .mono').first()).toContainText('to -16 LUFS')
  // Both shapes are really drawn: the sound now, and how it will be.
  await expect.poll(() => page.locator('.waveform canvas').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (d.length / 4) }), { timeout: 8000 }).toBeGreaterThan(0.05)
  await shot(r, 'volume-normaliser')
  await page.getByRole('button', { name: 'Level 3 files' }).click()
  await ready(r, 3)
  expect(readdirSync(r.out).sort()).toEqual(['boat-level.mp4', 'close up-level.flac', 'far away-level.wav'])
  // Chromium comments on this test reading the drawing again and again.
  expect(r.problems.filter((p) => !/willReadFrequently/.test(p))).toEqual([])
  await r.close()
})
