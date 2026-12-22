import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { degrees, PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import annotate from '../../src/tools/pdf-annotate/backend'
import { withPdf } from '../../src/worker/render'
import { makeForm, makePdf } from '../make'
import { context, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const none = { marks: [], answers: {}, flatten: false }
/** The colour at a point given in shares of the page. */
const colourAt = (file: string, page: number, x: number, y: number): Promise<number[]> => withPdf(context(dir), file, async (d) => {
  const p = await d.draw(page, 144)
  const data = await p.image.toBuffer()
  const i = (Math.round(y * p.height) * p.width + Math.round(x * p.width)) * 3
  return [...data.subarray(i, i + 3)]
})

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery annotate 署名 ✍️ '))
  await makePdf(at('契約 📝.pdf'), 'Contract', 3, [400, 600])
  const doc = await PDFDocument.load(await readFile(at('契約 📝.pdf')))
  doc.getPage(1).setRotation(degrees(90))
  doc.getPage(2).setRotation(degrees(270))
  doc.getPage(2).setCropBox(50, 80, 300, 400)
  await writeFile(at('turned.pdf'), await doc.save())
  await makeForm(at('form.pdf'))
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('annotate', () => {
  it('puts every kind of mark where it was drawn, on turned and cropped pages too', async () => {
    const png = `data:image/png;base64,${(await sharp({ create: { width: 40, height: 20, channels: 4, background: '#0000ff' } }).png().toBuffer()).toString('base64')}`
    const before = await hash(at('turned.pdf'))
    // Page sizes as they are shown: 400x600, 600x400, and a 300x400 crop turned to 400x300.
    const sizes = [[400, 600], [600, 400], [400, 300]] as const
    const marks = sizes.flatMap(([w, h], i) => {
      const page = i + 1
      return [
        { kind: 'highlight', page, colour: '#ffff00', boxes: [{ x: w * 0.7, y: h * 0.05, w: w * 0.2, h: h * 0.05 }] },
        { kind: 'pen', page, colour: '#ff0000', width: 8, points: [[w * 0.6, h * 0.95], [w * 0.75, h * 0.95], [w * 0.9, h * 0.95]] },
        { kind: 'text', page, colour: '#008000', x: w * 0.1, y: h * 0.8, size: 14, text: '署名 Signed\nsecond line' },
        { kind: 'picture', page, x: w * 0.8, y: h * 0.7, w: w * 0.1, h: h * 0.1, png }
      ]
    })
    const r = await runIn(dir, annotate, [at('turned.pdf')], { ...none, marks }, 'marks')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['turned-signed.pdf'])
    for (const page of [1, 2, 3]) {
      expect(await colourAt(r.outputs[0]!, page, 0.88, 0.08), `highlight ${page}`).toEqual([255, 255, 0])
      expect(await colourAt(r.outputs[0]!, page, 0.75, 0.95), `pen ${page}`).toEqual([255, 0, 0])
      expect(await colourAt(r.outputs[0]!, page, 0.85, 0.75), `picture ${page}`).toEqual([0, 0, 255])
      expect(await withPdf(context(dir), r.outputs[0]!, async (d) => d.text(page))).toMatch(/署名 Signed\s+second line/)
    }
    await tool('qpdf/qpdf', ['--check', r.outputs[0]!])
    expect(await hash(at('turned.pdf'))).toBe(before)
  })
  it('fills in every kind of form box, and can lock the answers', async () => {
    const answers = { name: 'Zoë 山田', notes: 'First\nSecond', agree: 'Yes', colour: 'Teal' }
    const doc = await PDFDocument.load(await readFile(at('form.pdf')))
    const radio = doc.getForm().getRadioGroup('size').acroField.getWidgets().map((w) => w.getOnValue()!.decodeText())
    const r = await runIn(dir, annotate, [at('form.pdf')], { ...none, answers: { ...answers, size: radio[1]! } }, 'form')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['form-filled.pdf'])
    const form = (await PDFDocument.load(await readFile(r.outputs[0]!))).getForm()
    expect([form.getTextField('name').getText(), form.getTextField('notes').getText(), form.getCheckBox('agree').isChecked(), form.getRadioGroup('size').getSelected(), form.getDropdown('colour').getSelected()]).toEqual(['Zoë 山田', 'First\nSecond', true, 'Large', ['Teal']])
    const byName = await runIn(dir, annotate, [at('form.pdf')], { ...none, answers: { size: 'Small', agree: '' } }, 'export')
    expect((await PDFDocument.load(await readFile(byName.outputs[0]!))).getForm().getRadioGroup('size').getSelected()).toBe('Small')
    const flat = await runIn(dir, annotate, [at('form.pdf')], { ...none, answers, flatten: true }, 'flat')
    expect((await PDFDocument.load(await readFile(flat.outputs[0]!))).getForm().getFields().filter((f) => f.acroField.getWidgets().length && f.getName() === 'name')).toEqual([])
    expect(await withPdf(context(dir), flat.outputs[0]!, async (d) => d.text(1))).toContain('山田')
  })
  it('explains what it cannot do', async () => {
    const text = { kind: 'text', page: 1, colour: '#000000', x: 1, y: 1, size: 12, text: 'hi' }
    expect((await runIn(dir, annotate, [at('form.pdf')], none, 'no')).end).toMatchObject({ message: 'There is nothing to save yet.' })
    expect((await runIn(dir, annotate, [at('form.pdf')], { ...none, marks: [{ ...text, page: 9 }] }, 'no')).end).toMatchObject({ message: 'This PDF has changed since you opened it.' })
    expect((await runIn(dir, annotate, [at('form.pdf')], { ...none, marks: [{ ...text, text: 'done 🤫' }] }, 'no')).end).toMatchObject({ message: 'Some of these characters cannot be written into a PDF.' })
    expect((await runIn(dir, annotate, [at('form.pdf')], { ...none, marks: [{ ...text, colour: 'red' }] }, 'no')).end.type).toBe('failed')
    await writeFile(at('broken.pdf'), 'no')
    expect((await runIn(dir, annotate, [at('broken.pdf')], { ...none, marks: [text] }, 'no')).end).toMatchObject({ message: 'This PDF could not be read.' })
  })
})
