import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makePdf } from '../make'
import { drop, launch as start, resize, type Running } from './helpers'

const launch = (settings?: object): Promise<Running> => start(settings, {}, process.env['ORRERY_EXE'])
const shot = async (r: Running, name: string): Promise<void> => {
  if (!process.env['ORRERY_SHOTS']) return
  await r.page.waitForTimeout(500)
  await r.page.screenshot({ path: join('screenshots', `${name}.png`) })
}
const lock = (from: string, to: string, password: string): void =>
  void execFileSync('resources/bin/qpdf/qpdf.exe', ['--encrypt', password, 'owner', '256', '--print=none', '--extract=n', '--', from, to])

test('reads PDFs in tabs, searches, follows the outline, and remembers the place', async () => {
  const r = await launch()
  const { page } = r
  await resize(r, 1280, 720)
  const [a, b, locked, bad] = ['星図 atlas 🔭.pdf', 'second paper.pdf', 'secret.pdf', 'broken.pdf'].map((n) => join(r.dir, n)) as [string, string, string, string]
  await makePdf(a, 'Star atlas', 12)
  await makePdf(b, 'Second paper', 2)
  lock(b, locked, 'open me')
  writeFileSync(bad, 'nothing here')

  await drop(page, [a])
  await page.locator('[data-tool="pdf-viewer"] .hit').click()
  await expect(page.locator('.textLayer').first()).toContainText('Star atlas')
  await expect(page.locator('.page-box')).toContainText('of 12')
  // Something is really drawn, not only an empty page.
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.pdfViewer canvas')
    const d = c?.getContext('2d')?.getImageData(0, 0, c.width, c.height).data
    return d ? new Set(Array.from({ length: 4000 }, (_, i) => d[Math.floor((i * d.length) / 16000) * 4])).size : 0
  })).toBeGreaterThan(3)
  await shot(r, 'pdf-viewer')

  await page.keyboard.press('Control+f')
  await page.getByLabel('Find in this PDF').fill('vermilion')
  await expect(page.locator('.panel [role="status"]')).toHaveText('1 of 1')
  await expect(page.getByLabel('Page', { exact: true })).toHaveValue('3')
  await expect(page.locator('.highlight.selected')).toHaveText('vermilion')
  await page.getByRole('button', { name: 'Dark pages' }).click()
  await shot(r, 'pdf-find-dark')
  await page.getByLabel('Find in this PDF').fill('zebra')
  await expect(page.locator('.panel [role="status"]')).toHaveText('Not found')
  await page.getByText('Outline', { exact: true }).click()
  await page.getByRole('button', { name: 'Chapter 9' }).click()
  await expect(page.getByLabel('Page', { exact: true })).toHaveValue('9')
  await shot(r, 'pdf-outline')

  await drop(page, [locked])
  await expect(page.getByRole('heading', { name: 'This PDF is locked' })).toBeVisible()
  await page.getByLabel('Password').fill('wrong')
  await page.keyboard.press('Enter')
  await expect(page.getByText('That password did not work.')).toBeVisible()
  await page.getByLabel('Password').fill('open me')
  await page.keyboard.press('Enter')
  await expect(page.locator('.page-box')).toContainText('of 2')
  await drop(page, [bad])
  await expect(page.getByRole('heading', { name: 'This PDF could not be opened' })).toBeVisible()

  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Close 星図 atlas 🔭.pdf' }).click()
  await drop(page, [a])
  await expect(page.getByLabel('Page', { exact: true })).toHaveValue('9')
  // Broken files make pdf.js write these warnings, so ignore only those.
  expect(r.problems.filter((p) => !/Invalid PDF|InvalidPDF|Indexing all PDF objects/i.test(p))).toEqual([])
  await r.close()
})

test('unlocks a PDF, then merges it after reordering', async () => {
  const r = await launch({ homeView: 'list' })
  const { page } = r
  await resize(r, 1280, 720)
  const [plain, locked, other] = ['plain.pdf', 'bank letter 🔒.pdf', 'appendix.pdf'].map((n) => join(r.dir, n)) as [string, string, string]
  await makePdf(plain, 'Letter', 3)
  await makePdf(other, 'Appendix', 1)
  lock(plain, locked, 'tide')
  await drop(page, [locked])
  await page.locator('[data-tool="pdf-unlocker"]').first().click()
  await expect(page.locator('.state')).toHaveText('Needs its password to open.')
  await page.getByLabel('Password', { exact: true }).fill('tide')
  await expect(page.locator('.state')).toHaveText('The password fits. Ready to unlock.')
  await shot(r, 'pdf-unlocker')
  await page.getByRole('button', { name: 'Unlock 1 PDF' }).click()
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()

  await page.getByRole('button', { name: 'Send to…' }).click()
  await page.locator('.menu li').getByRole('button', { name: 'Merge' }).click()
  await drop(page, [other])
  await expect(page.locator('.papers li')).toHaveCount(2)
  await expect(page.locator('.papers canvas:visible')).toHaveCount(2)
  const grip = async (i: number) => (await page.locator('.grip').nth(i).boundingBox())!
  const [from, to] = [await grip(1), await grip(0)]
  await page.mouse.move(from.x + 10, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(to.x + 10, to.y + 12, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('.papers li').first()).toContainText('appendix.pdf')
  await shot(r, 'pdf-merge')
  await page.locator('.grip').first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.papers li').first()).toContainText('bank letter')
  await page.getByLabel('Name of the new PDF').fill('Everything')
  await page.getByRole('button', { name: 'Merge 2 PDFs' }).click()
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()
  expect(readdirSync(r.out).sort()).toEqual(['Everything.pdf', 'bank letter 🔒-unlocked.pdf'])
  expect(execFileSync('resources/bin/qpdf/qpdf.exe', ['--show-npages', join(r.out, 'Everything.pdf')], { encoding: 'utf8' }).trim()).toBe('4')
  expect(r.problems).toEqual([])
  await r.close()
})
