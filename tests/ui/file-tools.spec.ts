import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { launch as start, openWith, resize, shot, type Running } from './helpers'

const launch = async (settings: object = {}): Promise<Running> => { const r = await start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE']); await resize(r, 1280, 720); return r }
const put = (dir: string, name: string, size = 20, at?: string): string => { const p = join(dir, name); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, Buffer.alloc(size, name)); if (at) utimesSync(p, new Date(at), new Date(at)); return p }
/** The real Recycle Bin is never used. Files "thrown away" here go to a folder of the test's own. */
const standIn = (r: Running, answer: number): Promise<void> => r.app.evaluate(({ dialog, shell }, choice) => {
  const g = globalThis as unknown as { binned: string[]; said: string }
  g.binned = []
  dialog.showMessageBox = ((_: unknown, o: { detail: string }) => { g.said = o.detail; return Promise.resolve({ response: choice, checkboxChecked: false }) }) as never
  shell.trashItem = (p: string) => { g.binned.push(p); return Promise.resolve() }
}, answer)
const binned = (r: Running): Promise<{ binned: string[]; said: string }> => r.app.evaluate(() => { const g = globalThis as unknown as { binned: string[]; said: string }; return { binned: g.binned, said: g.said } })

test('renames a batch as previewed, then undoes it', async () => {
  const r = await launch()
  const { page } = r
  const dir = join(r.dir, '旅 trip')
  const files = ['IMG_2041.JPG', 'IMG_2042.JPG', 'IMG_2055.JPG', 'notes from kyoto.txt'].map((n, i) => put(dir, n, 20, `2026-05-0${i + 1}T09:30:00`))
  await openWith(r, 'bulk-renamer', files)
  await expect(page.locator('.rename-list [role="row"]')).toHaveCount(5)
  await expect(page.getByRole('button', { name: 'Rename', exact: true })).toBeDisabled()
  await page.getByLabel('New name').fill('Kyoto {date} {n}')
  await page.getByText('Small letters in .JPG').click()
  await expect(page.locator('.rename-list')).toContainText('Kyoto 2026-05-01 01.jpg')
  await shot(r, 'bulk-renamer')
  await page.getByLabel('New name').fill('Kyoto')
  await expect(page.locator('.rename-list')).toContainText('Another file would get the same name')
  await expect(page.getByRole('button', { name: /^Rename 4/ })).toBeDisabled()
  await page.getByLabel('New name').fill('Kyoto {n}')
  await page.getByRole('button', { name: 'Rename 4 files' }).click()
  await expect(page.getByRole('heading', { name: '4 files renamed' })).toBeVisible()
  expect(readdirSync(dir)).toEqual(['Kyoto 01.jpg', 'Kyoto 02.jpg', 'Kyoto 03.jpg', 'Kyoto 04.txt'])
  await page.locator('.outcome').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: '4 names put back' })).toBeVisible()
  expect(readdirSync(dir)).toEqual(['IMG_2041.JPG', 'IMG_2042.JPG', 'IMG_2055.JPG', 'notes from kyoto.txt'])
  expect(r.problems).toEqual([])
  await r.close()
})

test('sorts a folder as previewed, then undoes it', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  mkdirSync('test-results', { recursive: true })
  const dir = mkdtempSync(resolve('test-results', 'downloads 港 '))
  try {
    for (const n of ['boarding pass.pdf', 'budget 2026.xlsx', 'harbour.jpg', 'lighthouse.png', 'ferry.mp4', 'setup.exe', 'song.flac', 'readme', 'half.crdownload', 'kept/inner.jpg']) put(dir, n)
    await openWith(r, 'folder-organiser', [])
    await r.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [p] })) as never }, dir)
    await page.getByRole('button', { name: 'Choose a folder' }).click()
    await expect(page.locator('.sorted')).toContainText('Pictures')
    await page.locator('.sorted summary').first().click()
    await shot(r, 'folder-organiser')
    await page.getByRole('button', { name: 'Sort 8 files' }).click()
    await expect(page.getByRole('heading', { name: '8 files sorted into 6 folders' })).toBeVisible()
    expect(readdirSync(dir).sort()).toEqual(['Documents', 'Music', 'Other', 'Pictures', 'Programs', 'Videos', 'half.crdownload', 'kept'])
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.getByText('There are no loose files here.')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('heading', { name: '8 files put back' })).toBeVisible()
    expect(readdirSync(dir)).toHaveLength(10)
    expect(r.problems).toEqual([])
  } finally { await r.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('finds duplicates, always leaves one, and asks before removing', async () => {
  const r = await launch()
  const { page } = r
  const dir = join(r.dir, 'photos 写真')
  const copy = (name: string, fill: string, at: string): void => { const p = join(dir, name); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, Buffer.alloc(1_400_000, fill)); utimesSync(p, new Date(at), new Date(at)) }
  copy('harbour at dusk.jpg', 'a', '2024-05-01'); copy('backup/harbour at dusk.jpg', 'a', '2025-01-02'); copy('backup/old phone/IMG_0001.jpg', 'a', '2026-02-03')
  copy('film.mp4', 'b', '2024-06-01'); copy('film copy.mp4', 'b', '2026-06-01'); copy('unique.bin', 'c', '2026-06-01')
  await openWith(r, 'duplicate-finder', [])
  await r.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [p] })) as never }, dir)
  await page.getByRole('button', { name: 'Choose a folder' }).click()
  await page.getByRole('button', { name: 'Look for duplicates' }).click()
  await expect(page.locator('.dupes section')).toHaveCount(2, { timeout: 15_000 })
  await expect(page.locator('.dupes li[data-off="false"]')).toHaveCount(2)
  await shot(r, 'duplicate-finder')
  // The last copy cannot be marked.
  const film = page.locator('.dupes section').nth(1)
  await film.locator('li[data-off="false"] input').click()
  await expect(page.getByText('One copy has to stay.')).toBeVisible()
  await standIn(r, 1)
  await page.getByRole('button', { name: 'Move 3 files to the Recycle Bin' }).click()
  await expect.poll(async () => (await binned(r)).said ?? '').toContain('film copy.mp4')
  expect((await binned(r)).binned).toEqual([])
  await expect(page.locator('.dupes section')).toHaveCount(2)
  await standIn(r, 0)
  await page.getByRole('button', { name: 'Move 3 files to the Recycle Bin' }).click()
  await expect(page.getByRole('heading', { name: 'All done' })).toBeVisible()
  expect((await binned(r)).binned.map((p) => p.slice(dir.length + 1)).sort()).toEqual(['backup\\harbour at dusk.jpg', 'backup\\old phone\\IMG_0001.jpg', 'film copy.mp4'])
  expect(existsSync(join(dir, 'film.mp4'))).toBe(true)
  expect(r.problems).toEqual([])
  await r.close()
})

test('maps a folder, walks into it, and removes one thing', async () => {
  const r = await launch({ theme: 'deep-field' })
  const { page } = r
  const dir = join(r.dir, 'My drive')
  for (const [n, kb] of [['Games/Harbour Sim/world.pak', 4200], ['Games/Harbour Sim/sounds.pak', 1700], ['Games/Kart/data.bin', 2100], ['Videos/ferry.mp4', 2600], ['Videos/dusk.mov', 1900], ['Photos/2025/a.raw', 900], ['Photos/2025/b.raw', 800], ['Photos/2026/c.raw', 700], ['Documents/thesis.pdf', 300], ['pagefile.old', 1200]] as const) put(dir, n, kb * 1000)
  await openWith(r, 'disk-map', [])
  await expect(page.locator('.drive').first()).toBeVisible({ timeout: 10_000 })
  await r.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [p] })) as never }, dir)
  await page.getByRole('button', { name: 'Choose a folder' }).click()
  await page.getByRole('button', { name: 'Map this folder' }).click()
  await expect(page.locator('.plot').first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.facts')).toContainText('16 MB')
  await shot(r, 'disk-map')
  await page.locator('.plot', { hasText: 'Games' }).dblclick()
  await expect(page.locator('.crumbs [aria-current="true"]')).toHaveText('Games')
  await page.locator('.plot', { hasText: 'Kart' }).click()
  await standIn(r, 0)
  await page.getByRole('button', { name: 'Move to the Recycle Bin' }).click()
  await expect(page.locator('.plot', { hasText: 'Kart' })).toHaveCount(0)
  expect((await binned(r)).binned).toEqual([join(dir, 'Games', 'Kart')])
  await expect(page.locator('.facts')).toContainText('5.9 MB')
  expect(r.problems).toEqual([])
  await r.close()
})
