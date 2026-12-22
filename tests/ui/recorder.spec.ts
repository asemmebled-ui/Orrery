import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, openWith, ready, resize, shot, type Running } from './helpers'

// One at a time, or each would find the other's card.
test.describe.configure({ mode: 'default' })

interface Look { format: { duration: string }; streams: { codec_name: string; codec_type: string; width: number; height: number }[] }
const look = (p: string): Look => JSON.parse(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p], { encoding: 'utf8' })) as Look
const TITLE = 'Orrery test card'
/**
 * Records only a card this test draws. Every other window and the real screen are taken out of the list,
 * so nothing of the person's own is ever photographed. The microphone is Chromium's pretend one.
 */
async function prepare(settings: object = {}): Promise<Running> {
  const r = await launch({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'], ['--use-fake-device-for-media-stream'])
  await resize(r, 1280, 720)
  const card = (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600"><rect width="480" height="300" fill="#e02020"/><rect x="480" width="480" height="300" fill="#20a040"/><rect y="300" width="480" height="300" fill="#2040e0"/><rect x="480" y="300" width="480" height="300" fill="#f0f0f0"/></svg>')).png().toBuffer()).toString('base64')
  await r.app.evaluate(async ({ BrowserWindow, desktopCapturer, nativeImage, screen }, { title, card }) => {
    // On the screen the recorder offers first, and above other windows: Windows only sends pictures of what changes in view.
    const first = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }))[0]
    const place = (screen.getAllDisplays().find((d) => String(d.id) === first?.display_id) ?? screen.getPrimaryDisplay()).workArea
    const w = new BrowserWindow({ width: 640, height: 400, useContentSize: true, x: place.x + 60, y: place.y + 60, alwaysOnTop: true, focusable: false, frame: false, title, show: false, webPreferences: { backgroundThrottling: false } })
    // The dot keeps moving, since a still window sends few pictures.
    await w.loadURL(`data:text/html,${encodeURIComponent(`<title>${title}</title><style>body{margin:0;overflow:hidden;height:100vh;background:conic-gradient(#20a040 0 25%,#f0f0f0 0 50%,#2040e0 0 75%,#e02020 0)}i{position:absolute;left:50%;top:50%;width:12px;height:12px;background:#000;animation:a .5s linear infinite alternate}@keyframes a{to{transform:translateX(30px)}}</style><i></i>`)}`)
    w.showInactive()
    const real = desktopCapturer.getSources.bind(desktopCapturer)
    const picture = nativeImage.createFromBuffer(Buffer.from(card, 'base64'))
    desktopCapturer.getSources = (async (o: Electron.SourcesOptions) => (await real(o)).filter((s) => s.id.startsWith('screen') || s.name === title).map((s) => (s.id.startsWith('screen') && o.thumbnailSize?.width ? { id: s.id, name: s.name, display_id: s.display_id, thumbnail: picture } : s))) as never
  }, { title: TITLE, card })
  await openWith(r, 'screen-recorder', [])
  return r
}
const frame = async (r: Running, p: string): Promise<(x: number, y: number) => number[]> => {
  const to = join(r.dir, 'frame.png')
  execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', '-ss', '1', '-i', p, '-frames:v', '1', '-update', '1', '-y', to])
  const { data, info } = await sharp(to).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return (x, y) => { const i = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 3; return [...data.subarray(i, i + 3)] }
}
const near = (a: number[], b: number[]): boolean => a.every((v, i) => Math.abs(v - b[i]!) < 45)
const start = (r: Running): Promise<void> => r.page.getByRole('button', { name: 'Start recording' }).click()

test('records a window with a microphone, pauses, and is shown everywhere', async () => {
  const r = await prepare()
  const { page } = r
  await page.getByText('Window', { exact: true }).click()
  await page.getByRole('button', { name: TITLE }).click()
  await page.getByLabel('Microphone').selectOption({ index: 1 })
  await page.getByText('Minimise Orrery first').click()
  await shot(r, 'recorder-windows')
  await start(r)
  await expect(page.locator('.recording .big')).toHaveText('3')
  // The countdown names the window too, so this waits for the sign that it has really begun.
  await expect(page.locator('.rec-chip')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(2500)
  await shot(r, 'recorder-running')
  await page.getByRole('button', { name: 'Pause' }).click()
  const held = await page.locator('.recording .big').textContent()
  await page.waitForTimeout(1500)
  expect(await page.locator('.recording .big').textContent()).toBe(held)
  await page.getByRole('button', { name: 'Carry on' }).click()
  // Leaving the tool does not stop it.
  await page.getByRole('button', { name: 'Orrery, go home' }).click()
  await page.waitForTimeout(1000)
  await page.locator('.rec-chip').click()
  await page.locator('[data-tool="screen-recorder"]').first().click()
  await ready(r, 1)
  const out = join(r.out, readdirSync(r.out)[0]!)
  expect(out).toMatch(/Recording \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/)
  const a = look(out)
  expect(a.streams.map((s) => s.codec_name).sort()).toEqual(['aac', 'h264'])
  expect(a.streams.find((s) => s.codec_type === 'video')!.width).toBeGreaterThanOrEqual(640)
  // The pause is not in it.
  expect(Number(a.format.duration)).toBeGreaterThan(3.2)
  expect(Number(a.format.duration)).toBeLessThan(5.6)
  const at = await frame(r, out)
  expect([near(at(0.2, 0.2), [224, 32, 32]), near(at(0.8, 0.2), [32, 160, 64]), near(at(0.2, 0.8), [32, 64, 224]), near(at(0.8, 0.8), [240, 240, 240])]).toEqual([true, true, true, true])
  // Chromium's pretend microphone beeps, so silence would mean the sound was lost.
  const raw = join(r.dir, 'sound.raw')
  execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', '-i', out, '-ac', '1', '-ar', '8000', '-f', 's8', raw])
  expect(readFileSync(raw).reduce((n, v) => Math.max(n, Math.abs((v << 24) >> 24)), 0)).toBeGreaterThan(12)
  expect(readdirSync(join(r.dir, 'profile', 'unfinished'))).toEqual([])
  expect(r.problems).toEqual([])
  await r.close()
})

test('records a region of the screen with the PC sound', async () => {
  const r = await prepare({ theme: 'deep-field' })
  const { page } = r
  await page.getByText('Region', { exact: true }).click()
  await expect(page.locator('.crop')).toBeVisible()
  await page.getByRole('checkbox', { name: /^The PC's sound/ }).check()
  await page.getByRole('checkbox', { name: /^Count down/ }).uncheck()
  await page.getByRole('checkbox', { name: /^Minimise/ }).uncheck()
  await shot(r, 'recorder-region')
  const screen = (await page.locator('.strip .mono').textContent())!.split(' × ').map(Number) as [number, number]
  await start(r)
  await expect(page.locator('.rec-chip')).toBeVisible({ timeout: 10_000 })
  // Orrery leaves itself out of what it records.
  expect(await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Orrery')!.isContentProtected())).toBe(true)
  await page.waitForTimeout(2200)
  // What the stop keys send. Pressing them for real could reach the person's own programs.
  await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Orrery')!.webContents.send('stopRecording', null))
  await ready(r, 1)
  expect(await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Orrery')!.isContentProtected())).toBe(false)
  const a = look(join(r.out, readdirSync(r.out)[0]!))
  expect(a.streams.map((s) => s.codec_type).sort()).toEqual(['audio', 'video'])
  const v = a.streams.find((s) => s.codec_type === 'video')!
  expect(Math.abs(v.width / screen[0] - 0.6)).toBeLessThan(0.01)
  expect(Math.abs(v.height / screen[1] - 0.6)).toBeLessThan(0.01)
  expect(Number(a.format.duration)).toBeGreaterThan(1.2)
  expect(r.problems).toEqual([])
  await r.close()
})

test('cancels a countdown, and saves a recording that was cut off', async () => {
  const r = await prepare({ theme: 'atlas' })
  const { page } = r
  const unfinished = join(r.dir, 'profile', 'unfinished')
  await page.getByText('Window', { exact: true }).click()
  await page.getByRole('button', { name: TITLE }).click()
  await start(r)
  await expect(page.locator('.recording .big')).toHaveText('2', { timeout: 10_000 })
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => readdirSync(unfinished)).toEqual([])
  // What a crash leaves: a file that simply stops in the middle.
  const whole = join(r.dir, 'whole.mkv')
  execFileSync('resources/bin/ffmpeg/ffmpeg.exe', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=641x401:r=30:d=6', '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv444p', whole])
  const bytes = readFileSync(whole)
  writeFileSync(join(unfinished, 'recording-1797900000000-123e4567-e89b-42d3-a456-426614174000.mkv'), bytes.subarray(0, Math.floor(bytes.length * 0.6)))
  await page.getByRole('button', { name: 'Look again' }).click()
  await expect(page.getByText('was never saved')).toBeVisible()
  await shot(r, 'recorder-lost')
  await page.getByRole('button', { name: 'Save it now' }).click()
  await ready(r, 1)
  const a = look(join(r.out, readdirSync(r.out)[0]!))
  expect(a.streams[0]).toMatchObject({ codec_name: 'h264', width: 640, height: 400 })
  expect(Number(a.format.duration)).toBeGreaterThan(2)
  await expect.poll(() => readdirSync(unfinished)).toEqual([])
  expect(r.problems).toEqual([])
  await r.close()
})

test('records the whole screen at full speed while Orrery is minimised, as it does by default', async () => {
  const r = await prepare()
  const { page } = r
  await expect(page.locator('.strip .mono')).toContainText('×')
  const screen = (await page.locator('.strip .mono').textContent())!.split(' × ').map(Number) as [number, number]
  const main = <T>(work: 'hidden' | 'stop'): Promise<T> => r.app.evaluate(({ BrowserWindow }, what) => { const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'Orrery')!; if (what === 'stop') w.webContents.send('stopRecording', null); return w.isMinimized() }, work) as Promise<T>
  await start(r)
  await expect.poll(() => main<boolean>('hidden'), { timeout: 12_000 }).toBe(true)
  await page.waitForTimeout(4500)
  await main('stop')
  await ready(r, 1)
  expect(await main<boolean>('hidden')).toBe(false)
  const out = join(r.out, readdirSync(r.out)[0]!)
  const a = look(out)
  expect(a.streams).toHaveLength(1)
  expect(a.streams[0]).toMatchObject({ codec_name: 'h264', width: screen[0], height: screen[1] })
  expect(Number(a.format.duration)).toBeGreaterThan(3.5)
  // The card keeps moving, so a slowed-down window would show as missing pictures.
  const count = Number(execFileSync('resources/bin/ffmpeg/ffprobe.exe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim())
  expect(count / Number(a.format.duration)).toBeGreaterThan(20)
  expect(r.problems).toEqual([])
  await r.close()
})
