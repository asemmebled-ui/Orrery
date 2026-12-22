import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { launch, openWith, ready, resize, shot } from './helpers'

const NOTE = ['Harbour office, 22 December', 'Berth 14 is free from noon on Thursday.', 'Please bring the signed form and the key', 'to the green door by the slipway.', 'Tide: high water 13:52, 4.6 m.']
test('reads a screenshot and a scanned PDF', async () => {
  const r = await launch({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const art = (w: number, h: number, size: number, bg: string, fg: string): Promise<Buffer> => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/>${NOTE.map((t, i) => `<text x="${w * 0.09}" y="${h * 0.14 + i * size * 1.9}" font-size="${i ? size : size * 1.3}" font-family="Georgia" fill="${fg}">${t}</text>`).join('')}</svg>`)).png().toBuffer()
  const [shotFile, scan] = [join(r.dir, 'メモ note.png'), join(r.dir, 'scan 港.pdf')]
  writeFileSync(shotFile, await art(900, 520, 34, '#f4efe2', '#23201b'))
  const doc = await PDFDocument.create()
  const im = await doc.embedPng(await sharp(await art(1240, 1754, 44, '#fbfaf5', '#222222')).rotate(-1.6, { background: '#fbfaf5' }).png().toBuffer())
  doc.addPage([595, 842]).drawImage(im, { x: 0, y: 0, width: 595, height: 842 })
  writeFileSync(scan, await doc.save())

  await openWith(r, 'image-to-text', [shotFile])
  await expect(page.locator('#found')).toHaveValue(/Berth 14 is free from noon on Thursday\./, { timeout: 20_000 })
  await expect(page.locator('.word-boxes rect').first()).toBeAttached()
  await shot(r, 'image-to-text')
  await page.getByRole('button', { name: 'Save as a text file' }).click()
  await ready(r, 1)

  await openWith(r, 'pdf-ocr', [scan])
  await expect(page.locator('.read-text')).toContainText('green door by the slipway', { timeout: 20_000 })
  await shot(r, 'pdf-ocr')
  await page.getByRole('button', { name: 'Make it searchable' }).click()
  await ready(r, 1)
  expect(readdirSync(r.out).sort()).toEqual(['scan 港-searchable.pdf', 'メモ note.txt'])
  expect(r.problems).toEqual([])
  await r.close()
})
