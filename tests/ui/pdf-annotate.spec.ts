import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { makeForm, makePdf } from '../make'
import { launch, openWith, ready, resize, shot } from './helpers'

test('highlights, draws, writes, signs and fills in a form', async () => {
  const r = await launch({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
  const { page } = r
  await resize(r, 1280, 720)
  const [doc, form] = ['契約 📝.pdf', 'form.pdf'].map((n) => join(r.dir, n)) as [string, string]
  await makePdf(doc, 'Charter', 2)
  await makeForm(form)
  await openWith(r, 'pdf-annotate', [doc])
  const board = page.locator('.board')
  await expect(page.locator('.page-fit canvas[data-ready]')).toBeVisible()
  const box = (await board.boundingBox())!
  const at = (x: number, y: number): [number, number] => [box.x + box.width * x, box.y + box.height * y]
  const drag = async (...points: [number, number][]): Promise<void> => {
    await page.mouse.move(...at(...points[0]!))
    await page.mouse.down()
    for (const p of points.slice(1)) await page.mouse.move(...at(...p), { steps: 6 })
    await page.mouse.up()
  }
  const bar = (name: string) => page.getByRole('toolbar').getByRole('button', { name, exact: true })

  await bar('Highlight').click()
  await expect(page.locator('.words span').first()).toBeAttached()
  await drag([0.12, 0.562], [0.5, 0.588])
  await expect(page.locator('.mark[data-kind="highlight"]')).toHaveCount(1)
  // Two lines of words, so two strips and nothing more.
  await expect(page.locator('.mark[data-kind="highlight"] rect')).toHaveCount(2)
  await bar('Draw').click()
  await drag([0.55, 0.3], [0.65, 0.22], [0.75, 0.32], [0.86, 0.24])
  await bar('Text').click()
  await page.mouse.click(...at(0.45, 0.4))
  await page.getByLabel('Text to add').fill('Checked 確認\n22 December')
  await page.keyboard.press('Escape')
  await expect(page.locator('.mark[data-kind="text"]')).toContainText('Checked 確認')
  await bar('Sign').click()
  await page.getByText('Type', { exact: true }).click()
  await page.getByLabel('Your name').fill('A. Harbour')
  await page.mouse.click(...at(0.7, 0.88))
  await expect(page.locator('.mark[data-kind="picture"]')).toHaveCount(1)
  await expect(bar('Select and fill')).toHaveAttribute('aria-pressed', 'true')
  const sign = page.locator('.mark[data-kind="picture"] image')
  const before = Number(await sign.getAttribute('x'))
  await drag([0.7, 0.88], [0.6, 0.86])
  expect(Number(await sign.getAttribute('x'))).toBeLessThan(before - 20)
  await shot(r, 'pdf-annotate')
  await bar('Undo').click()
  expect(Number(await sign.getAttribute('x'))).toBeCloseTo(before)
  await page.getByRole('button', { name: 'Save a copy' }).click()
  await ready(r, 1)
  expect((await PDFDocument.load(readFileSync(join(r.out, '契約 📝-signed.pdf')))).getPageCount()).toBe(2)

  await openWith(r, 'pdf-annotate', [form])
  await page.getByLabel('name', { exact: true }).fill('Robin Quay')
  await page.getByLabel('notes', { exact: true }).fill('Two masts\nBlue hull')
  await page.getByLabel('agree').check()
  await page.getByLabel('size').nth(1).check()
  await page.getByLabel('colour', { exact: true }).selectOption('Teal')
  await bar('Zoom to width').click()
  await shot(r, 'pdf-form')
  await page.getByRole('button', { name: 'Save a copy' }).click()
  await ready(r, 1)
  const f = (await PDFDocument.load(readFileSync(join(r.out, 'form-filled.pdf')))).getForm()
  expect([f.getTextField('name').getText(), f.getCheckBox('agree').isChecked(), f.getRadioGroup('size').getSelected(), f.getDropdown('colour').getSelected()]).toEqual(['Robin Quay', true, 'Large', ['Teal']])
  expect(r.problems).toEqual([])
  await r.close()
})
