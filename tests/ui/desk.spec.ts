import { expect, test, type Page } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch as start, openWith, ready, resize, shot, type Running } from './helpers'

const launch = async (settings: object = {}): Promise<Running> => { const r = await start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE']); await resize(r, 1280, 720); return r }

test('takes a region of a frozen screen, marks it up, and saves exactly what is shown', async () => {
  const r = await launch()
  const { page } = r
  const card = (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><rect width="1200" height="750" fill="#e8e2d0"/><rect width="600" height="375" fill="#c9d8e4"/><text x="660" y="130" font-family="Arial" font-size="44" fill="#1d2a3a">Harbour office</text><text x="660" y="200" font-family="Arial" font-size="30" fill="#1d2a3a">Password: lantern-42</text><circle cx="860" cy="480" r="110" fill="#d08a3c"/></svg>')).png().toBuffer()).toString('base64')
  // A small pretend screen, so the person's real one is neither covered nor photographed.
  await r.app.evaluate(({ desktopCapturer, nativeImage, screen }, png) => {
    const area = screen.getPrimaryDisplay().workArea
    const fake = { ...screen.getPrimaryDisplay(), id: 7, bounds: { x: area.x + 40, y: area.y + 40, width: 600, height: 375 }, size: { width: 600, height: 375 }, scaleFactor: 2 }
    screen.getAllDisplays = () => [fake]
    desktopCapturer.getSources = (() => Promise.resolve([{ id: 'screen:7:0', name: 'x', display_id: '7', thumbnail: nativeImage.createFromBuffer(Buffer.from(png, 'base64')) }])) as never
  }, card)
  await openWith(r, 'screenshot', [])
  await shot(r, 'screenshot-empty')
  const open = async (): Promise<Page> => { const [w] = await Promise.all([r.app.waitForEvent('window'), page.locator('.btn.primary, .chips .btn, .settings .btn', { hasText: /^Take a/ }).first().click()]); await w.locator('#shot[src]').waitFor(); await w.waitForTimeout(400); return w }
  // Escape changes nothing.
  let over = await open()
  await over.keyboard.press('Escape').catch(() => {})
  await expect.poll(() => over.isClosed()).toBe(true)
  await expect(page.getByRole('heading', { name: /Freeze the screen/ })).toBeVisible()
  over = await open()
  await over.mouse.move(300, 20)
  await over.mouse.down()
  await over.mouse.move(580, 330, { steps: 5 })
  await expect(over.locator('#size')).toHaveText('560 × 620')
  if (process.env['ORRERY_SHOTS']) await over.screenshot({ path: 'screenshots/screenshot-region.png' })
  await over.mouse.up().catch(() => {})
  const canvas = page.locator('.marking canvas')
  await expect(canvas).toBeVisible({ timeout: 10_000 })
  expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([560, 620])
  const b = (await canvas.boundingBox())!
  const drag = async (x0: number, y0: number, x1: number, y1: number): Promise<void> => { await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0); await page.mouse.down(); await page.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 4 }); await page.mouse.up() }
  await page.getByRole('radio', { name: 'Cover' }).click()
  await drag(0.36, 0.215, 0.78, 0.29)
  await page.getByRole('radio', { name: 'Arrow' }).click()
  await drag(0.12, 0.86, 0.3, 0.75)
  await page.getByRole('radio', { name: 'Text' }).click()
  await page.mouse.click(b.x + b.width * 0.06, b.y + b.height * 0.88)
  await page.getByLabel('Text to add').fill('The sun 港')
  await page.keyboard.press('Enter')
  await page.getByRole('radio', { name: 'Blur' }).click()
  await expect(page.getByText('For passwords and addresses, use Cover.')).toBeVisible()
  await drag(0.6, 0.45, 0.95, 0.6)
  await page.keyboard.press('Control+z')
  await page.getByRole('radio', { name: 'Box' }).click()
  await drag(0.28, 0.5, 0.84, 0.98)
  await shot(r, 'screenshot')
  const seen = Buffer.from((await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))).split(',')[1]!, 'base64')
  await page.getByRole('button', { name: 'Save the picture' }).click()
  await ready(r, 1)
  const out = join(r.out, readdirSync(r.out)[0]!)
  expect(out).toMatch(/Screenshot \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.png$/)
  const [saved, wanted] = await Promise.all([out, seen].map((x) => sharp(x).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
  expect([saved!.info.width, saved!.info.height]).toEqual([560, 620])
  expect(saved!.data.equals(wanted!.data)).toBe(true)
  // Nothing of the password is left under the cover: every pixel there is the same.
  const under = await sharp(out).extract({ left: 215, top: 140, width: 210, height: 34 }).removeAlpha().raw().toBuffer()
  expect(new Set(Array.from({ length: under.length / 3 }, (_, i) => under.subarray(i * 3, i * 3 + 3).toString('hex'))).size).toBe(1)
  expect(r.problems.filter((p) => !/willReadFrequently/.test(p))).toEqual([])
  await r.close()
})

test('remembers copied text only once it is turned on, and locks it on disk', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  // Replaced before anything is switched on, so the person's real clipboard is never read or changed.
  await r.app.evaluate(({ clipboard }) => {
    const g = globalThis as unknown as { board: { text: string; mark: string | null }; wrote: string[] }
    g.board = { text: 'copied long before', mark: null }
    g.wrote = []
    const c = clipboard as unknown as Record<string, unknown>
    c['readText'] = () => Promise.resolve(g.board.text)
    c['has'] = (f: string) => Promise.resolve(g.board.mark !== null && f.includes(`"${g.board.mark}"`))
    c['read'] = () => Promise.resolve([])
    c['writeText'] = (t: string) => { g.wrote.push(t); g.board = { text: t, mark: null }; return Promise.resolve() }
  })
  const copy = async (text: string, mark: string | null = null): Promise<void> => { await r.app.evaluate((_, b) => { (globalThis as unknown as { board: object }).board = b }, { text, mark }); await page.waitForTimeout(900) }
  const file = join(r.dir, 'profile', 'clipboard.bin')
  await openWith(r, 'clipboard-history', [])
  await copy('not agreed yet')
  await expect(page.getByRole('heading', { name: 'Off until you turn it on' })).toBeVisible()
  await page.getByRole('button', { name: 'Turn it on' }).click()
  await expect(page.getByRole('heading', { name: 'Copy something' })).toBeVisible()
  await copy('https://example.com/ferry')
  await copy('hunter2', 'ExcludeClipboardContentFromMonitorProcessing')
  await copy('Meet at pier 3, half past seven. 港')
  await copy('const tide = 4.2\nconst port = "Numazu"')
  await expect(page.locator('.clip-list li')).toHaveCount(3)
  await expect(page.locator('.clip-list')).not.toContainText('hunter2')
  await expect(page.locator('.promises')).toContainText('1 time so far')
  await page.locator('.clip-list li', { hasText: 'pier 3' }).getByRole('button', { name: 'Pin' }).click()
  await expect(page.locator('.clip-list li').first()).toContainText('pier 3')
  await shot(r, 'clipboard-history')
  await page.getByLabel('Find in what you copied').fill('tide')
  await page.keyboard.press('Enter')
  await expect.poll(() => r.app.evaluate(() => (globalThis as unknown as { wrote: string[] }).wrote)).toEqual(['const tide = 4.2\nconst port = "Numazu"'])
  const disk = readFileSync(file)
  for (const t of ['pier 3', 'hunter2', 'tide']) expect(disk.includes(t)).toBe(false)
  await page.getByLabel('Find in what you copied').fill('')
  await page.getByRole('button', { name: 'Pause' }).click()
  await copy('while paused')
  await expect(page.locator('.clip-list li')).toHaveCount(3)
  await r.app.evaluate(({ dialog }) => { dialog.showMessageBox = (() => Promise.resolve({ response: 1, checkboxChecked: false })) as never })
  await page.getByRole('button', { name: 'Delete the history…' }).click()
  await expect(page.locator('.clip-list')).toHaveCount(0)
  await expect.poll(() => existsSync(file)).toBe(false)
  expect(r.problems).toEqual([])
  await r.close()
})

test('keeps time in both windows, and moves on when it is over', async () => {
  const r = await launch({ theme: 'deep-field' })
  const { page } = r
  await r.app.evaluate(({ Notification }) => { Notification.isSupported = () => false })
  await openWith(r, 'focus-timer', [])
  await page.locator('.trio input').first().fill('2')
  await expect(page.locator('.focus-dial .time')).toHaveText('2:00')
  const [mini] = await Promise.all([r.app.waitForEvent('window'), page.getByRole('checkbox', { name: /^Small window/ }).click()])
  await mini.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.locator('.focus-dial .time')).toHaveText('1:58', { timeout: 5000 })
  expect(await mini.getByRole('timer').textContent()).toMatch(/^1:5[789]$/)
  expect(await r.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'Orrery timer')!; const [a, b] = w.getContentSize() as [number, number]; return [w.isAlwaysOnTop(), Math.abs(a - 252) < 9, Math.abs(b - 92) < 9] })).toEqual([true, true, true])
  await shot(r, 'focus-timer')
  if (process.env['ORRERY_SHOTS']) await mini.screenshot({ path: 'screenshots/focus-timer-mini.png' })
  // Two minutes go by at once.
  await r.app.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 125_000 })
  await expect(page.locator('.focus-dial .phase')).toHaveText('Short break', { timeout: 5000 })
  await expect(page.locator('.facts')).toContainText('2 min')
  await expect(page.locator('.moon[data-full="true"]')).toHaveCount(1)
  await mini.getByRole('button', { name: 'Close this small window' }).click().catch(() => {})
  await expect.poll(() => mini.isClosed()).toBe(true)
  await expect(page.getByRole('checkbox', { name: /^Small window/ })).not.toBeChecked()
  expect(JSON.parse(readFileSync(join(r.dir, 'profile', 'focus.json'), 'utf8'))).toMatchObject({ settings: { focus: 2 }, today: { count: 1, minutes: 2 } })
  expect(r.problems).toEqual([])
  await r.close()
})
