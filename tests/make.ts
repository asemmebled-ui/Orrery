import { writeFile } from 'node:fs/promises'
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb, type PDFRef } from 'pdf-lib'

/** A small real PDF: numbered pages, words to search for, a link, and an outline. */
export async function makePdf(path: string, title: string, pages: number, size: [number, number] = [420, 595]): Promise<void> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const refs: PDFRef[] = []
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage(size)
    refs.push(page.ref)
    page.drawText(title, { x: 40, y: size[1] - 70, size: 22, font })
    page.drawText(`Page ${i}`, { x: 40, y: size[1] - 100, size: 13, font })
    page.drawRectangle({ x: 40, y: size[1] - 300, width: 120, height: 160, color: rgb(0.15, 0.3, 0.45) })
    for (let l = 0; l < 14; l++) page.drawText(`Line ${l + 1}. The harbour light was ${i === 3 && l === 5 ? 'vermilion' : 'steady'} over the water.`, { x: 40, y: size[1] - 330 - l * 15, size: 11, font })
  }
  const outline = doc.context.nextRef()
  const items = refs.map(() => doc.context.nextRef())
  items.forEach((ref, i) => {
    const entry = doc.context.obj({ Title: PDFString.of(`Chapter ${i + 1}`), Parent: outline, Dest: [refs[i]!, PDFName.of('Fit')] })
    if (i > 0) entry.set(PDFName.of('Prev'), items[i - 1]!)
    if (i < items.length - 1) entry.set(PDFName.of('Next'), items[i + 1]!)
    doc.context.assign(ref, entry)
  })
  doc.context.assign(outline, doc.context.obj({ Type: 'Outlines', First: items[0]!, Last: items.at(-1)!, Count: items.length }))
  doc.catalog.set(PDFName.of('Outlines'), outline)
  await writeFile(path, await doc.save())
}

/** A form with one of each kind of box. */
export async function makeForm(path: string): Promise<void> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([420, 595])
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const form = doc.getForm()
  for (const [i, t] of ['Harbour membership', 'Name', 'Notes', 'I agree to the rules', 'Size of boat', 'Flag colour'].entries()) page.drawText(t, { x: 40, y: [530, 480, 430, 330, 290, 240][i]!, size: i ? 12 : 22, font })
  form.createTextField('name').addToPage(page, { x: 160, y: 472, width: 200, height: 22 })
  const notes = form.createTextField('notes')
  notes.enableMultiline()
  notes.addToPage(page, { x: 160, y: 370, width: 200, height: 72 })
  form.createCheckBox('agree').addToPage(page, { x: 160, y: 326, width: 16, height: 16 })
  const size = form.createRadioGroup('size')
  size.addOptionToPage('Small', page, { x: 160, y: 286, width: 16, height: 16 })
  size.addOptionToPage('Large', page, { x: 220, y: 286, width: 16, height: 16 })
  const colour = form.createDropdown('colour')
  colour.addOptions(['Amber', 'Teal'])
  colour.addToPage(page, { x: 160, y: 234, width: 120, height: 20 })
  await writeFile(path, await doc.save())
}
