import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { makePdf } from '../make'
import { drop, launch as start, openWith as open, ready, resize, shot, type Running } from './helpers'

const launch = (settings?: object): Promise<Running> => start({ homeView: 'list', ...settings }, {}, process.env['ORRERY_EXE'])
const qpdf = (args: string[]): string => execFileSync('resources/bin/qpdf/qpdf.exe', args, { encoding: 'utf8' }).trim()

test('protects, splits and organises', async () => {
  const r = await launch()
  const { page } = r
  await resize(r, 1280, 720)
  const [a, b, bad] = ['星図 atlas 🔭.pdf', 'insert me.pdf', 'broken.pdf'].map((n) => join(r.dir, n)) as [string, string, string]
  await makePdf(a, 'Star atlas', 12)
  await makePdf(b, 'Insert', 2, [595, 420])
  writeFileSync(bad, 'nothing here')

  await open(r, 'pdf-protect', [a])
  await expect(page.locator('.state')).toHaveText('Anyone can open this now.')
  const go = page.getByRole('button', { name: 'Protect 1 PDF' })
  await expect(go).toBeDisabled()
  await page.getByLabel('Password to open it').fill('tidal lantern 42')
  await expect(page.getByText('Type the same password in both boxes.')).toBeVisible()
  await page.getByLabel('Type it again').fill('tidal lantern 42')
  await page.getByText('Copy text and pictures').click()
  await shot(r, 'pdf-protect')
  await go.click()
  await ready(r, 1)
  expect(qpdf(['--password=tidal lantern 42', '--show-encryption', join(r.out, '星図 atlas 🔭-protected.pdf')])).toMatch(/extract for any purpose: not allowed[\s\S]*AESv3/)

  await open(r, 'pdf-split', [a])
  await page.getByRole('button', { name: 'Page 2', exact: true }).click()
  await page.getByRole('button', { name: 'Page 5', exact: true }).click({ modifiers: ['Shift'] })
  await expect(page.getByLabel('Pages', { exact: true })).toHaveValue('2-5')
  await page.getByLabel('Pages', { exact: true }).fill('2-5, 9')
  await expect(page.getByRole('button', { name: 'Page 9', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('canvas[data-ready]').nth(8)).toBeVisible()
  await shot(r, 'pdf-split')
  await page.getByText('One PDF for each range').click()
  await page.getByRole('button', { name: 'Make 2 PDFs' }).click()
  await ready(r, 2)
  expect(qpdf(['--show-npages', join(r.out, '星図 atlas 🔭-pages 02-05.pdf')])).toBe('4')

  await open(r, 'pdf-organiser', [a])
  const tiles = page.locator('.sort-grid > li')
  await expect(tiles).toHaveCount(12)
  await expect(page.getByRole('button', { name: 'Save 12 pages' })).toBeDisabled()
  const box = async (i: number) => (await tiles.nth(i).boundingBox())!
  const [from, to] = [await box(4), await box(0)]
  await page.mouse.move(from.x + 50, from.y + 50)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 60, { steps: 8 })
  await page.mouse.up()
  await expect(tiles.first()).toContainText('was 5')
  await tiles.first().locator('.tile').click()
  await page.getByRole('button', { name: 'Turn right' }).click()
  await page.getByRole('button', { name: 'Empty page' }).click()
  await drop(page, [b])
  await expect(tiles).toHaveCount(15)
  await tiles.nth(6).locator('.tile').focus()
  await page.keyboard.press('Control+ArrowRight')
  await tiles.first().locator('.tile').click()
  await tiles.nth(9).locator('.tile').click()
  await page.keyboard.press('Delete')
  await expect(tiles).toHaveCount(14)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tiles).toHaveCount(15)
  await shot(r, 'pdf-organiser')
  await page.getByRole('button', { name: 'Save 15 pages' }).click()
  await ready(r, 1)
  const made = await PDFDocument.load(readFileSync(join(r.out, '星図 atlas 🔭-organised.pdf')))
  expect(made.getPageCount()).toBe(15)
  expect(made.getPage(0).getRotation().angle).toBe(90)
  await drop(page, [bad])
  await expect(page.getByText('could not be opened. It may be damaged.')).toBeVisible()
  expect(r.problems.filter((p) => !/Invalid PDF|InvalidPDF|Indexing all PDF objects/i.test(p))).toEqual([])
  await r.close()
})

test('compresses, converts both ways and stamps', async () => {
  const r = await launch({ theme: 'atlas' })
  const { page } = r
  await resize(r, 1280, 720)
  const [scan, text, wide, tall] = ['scan 港.pdf', 'report.pdf', 'wide 🌊.jpg', 'tall.png'].map((n) => join(r.dir, n)) as [string, string, string, string]
  await makePdf(text, 'Quarterly report', 6)
  const art = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1700" height="2200"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#e6cf9c"/><stop offset="1" stop-color="#3c6076"/></linearGradient><filter id="n"><feTurbulence baseFrequency=".6" numOctaves="3"/><feBlend in="SourceGraphic" mode="multiply"/></filter></defs><rect width="1700" height="2200" fill="url(#g)" filter="url(#n)"/><circle cx="850" cy="900" r="420" fill="#f3e9d2"/></svg>')
  const jpg = await sharp(art).jpeg({ quality: 97 }).toBuffer()
  const doc = await PDFDocument.create()
  for (let i = 0; i < 3; i++) doc.addPage([612, 792]).drawImage(await doc.embedJpg(jpg), { x: 0, y: 0, width: 612, height: 792 })
  writeFileSync(scan, await doc.save())
  await sharp(art).resize(1600, 900, { fit: 'cover' }).jpeg().toFile(wide)
  await sharp(art).resize(600, 1100, { fit: 'cover' }).png().toFile(tall)

  await open(r, 'pdf-compress', [scan])
  await expect(page.locator('.ledger')).toContainText('% smaller', { timeout: 40_000 })
  await expect(page.locator('.page-fit canvas[data-ready]')).toBeVisible()
  await shot(r, 'pdf-compress')
  await page.getByRole('button', { name: 'Compress 1 PDF' }).click()
  await ready(r, 1)
  expect(statSync(join(r.out, 'scan 港-compressed.pdf')).size).toBeLessThan(statSync(scan).size / 2)

  await open(r, 'pdf-to-images', [text])
  await page.getByLabel('Pages', { exact: true }).fill('2-3')
  await page.getByText('Print', { exact: true }).click()
  await expect(page.locator('.ledger')).toContainText('1750 × 2479')
  await shot(r, 'pdf-to-images')
  await page.getByRole('button', { name: 'Make 2 pictures' }).click()
  await ready(r, 2)
  expect(await sharp(join(r.out, 'report-page 2.png')).metadata()).toMatchObject({ width: 1750, height: 2479 })

  await open(r, 'images-to-pdf', [wide, tall])
  await expect(page.locator('.sort-grid > li')).toHaveCount(2)
  await page.locator('.sort-grid .tile').first().focus()
  await page.keyboard.press('Control+ArrowRight')
  await expect(page.locator('.sort-grid > li').first()).toContainText('tall.png')
  await shot(r, 'images-to-pdf')
  await page.getByRole('button', { name: 'Bind 2 pictures' }).click()
  await ready(r, 1)
  expect(qpdf(['--show-npages', join(r.out, 'tall and 1 more.pdf')])).toBe('2')

  await open(r, 'pdf-watermark', [text])
  await page.getByLabel('Words').fill('社外秘 Confidential')
  await page.locator('.segmented').getByText('Page numbers').click()
  await page.getByText('Add page numbers').click()
  await page.getByLabel('Style').selectOption('n-of')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('.page-fit canvas[data-ready]')).toBeVisible()
  await shot(r, 'pdf-watermark')
  await page.getByRole('button', { name: 'Stamp 1 PDF' }).click()
  await ready(r, 1)
  expect(readdirSync(r.out)).toContain('report-watermarked.pdf')
  // pdf.js says this about hinting in Windows' own Japanese font. The letters still draw.
  expect(r.problems.filter((p) => !/TT: undefined function/.test(p))).toEqual([])
  await r.close()
})
