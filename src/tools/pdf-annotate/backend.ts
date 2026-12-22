import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { BlendMode, LineCapStyle, PDFCheckBox, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFTextField, rgb, type Color, type PDFDocument, type PDFImage } from 'pdf-lib'
import { defineBackend, UserError } from '../../shared/backend'
import { openForEdit, qpdf, savePdf } from '../../worker/pdf'
import { fontFor, sheet, type Sheet } from '../../worker/pdfpage'
import { annotateOptions, BASE, LINE, strokePath } from './options'

const paint = (hex: string): Color => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]))

async function fill(doc: PDFDocument, answers: Record<string, string | string[]>): Promise<void> {
  const form = doc.getForm()
  const written: string[] = []
  for (const [name, value] of Object.entries(answers)) {
    const field = form.getFieldMaybe(name)
    if (!field || field.isReadOnly()) continue
    const one = Array.isArray(value) ? (value[0] ?? '') : value
    try {
      if (field instanceof PDFTextField) {
        if (field.isRichFormatted()) field.disableRichFormatting()
        field.setText(one || undefined)
        written.push(one)
      } else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) {
        // The page shows each button's export text when it has one, while the form stores a state name.
        const at = field.acroField.getExportValues()?.findIndex((v) => v.decodeText() === one) ?? -1
        const state = at >= 0 ? field.acroField.getWidgets()[at]?.getOnValue() : undefined
        field.acroField.setValue(state ?? PDFName.of(one || 'Off'))
      } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
        // Answers arrive as stored values, while pdf-lib picks by the words people see.
        const options = field.acroField.getOptions().map((o) => ({ value: o.value.decodeText(), shown: (o.display ?? o.value).decodeText() }))
        const picked = (Array.isArray(value) ? value : [value]).filter(Boolean).map((v) => options.find((o) => o.value === v)?.shown ?? v)
        if (picked.length) field.select(picked)
        else field.clear()
        written.push(...options.map((o) => o.shown), ...picked)
      }
    } catch (e) {
      throw new UserError(`The answer for "${name}" does not fit this form.`, 'Shorten it, or leave that box empty.', String(e))
    }
  }
  if (written.length) form.updateFieldAppearances(await fontFor(doc, written.join('')))
}

export default defineBackend({
  options: annotateOptions,
  async run(ctx) {
    const { marks, answers, flatten } = ctx.options
    if (!marks.length && !Object.keys(answers).length) throw new UserError('There is nothing to save yet.', 'Mark a page or fill in a form first.')
    const file = ctx.files[0]!
    ctx.progress(null, 'Opening')
    const doc = await openForEdit(ctx, file)
    const pages = doc.getPages()
    if (Object.keys(answers).length) await fill(doc, answers)
    const words = marks.flatMap((m) => (m.kind === 'text' ? [m.text] : [])).join('')
    const font = words ? await fontFor(doc, words) : null
    const sheets = new Map<number, Sheet>()
    const pictures = new Map<string, PDFImage>()
    for (const [i, m] of marks.entries()) {
      ctx.signal.throwIfAborted()
      ctx.progress((i / marks.length) * 0.9, 'Drawing your marks')
      const page = pages[m.page - 1]
      if (!page) throw new UserError('This PDF has changed since you opened it.', 'Add it again and redo your marks.')
      const s = sheets.get(m.page) ?? sheet(doc, page)
      sheets.set(m.page, s)
      const up = (y: number): number => s.height - y
      if (m.kind === 'picture' && !pictures.has(m.png)) pictures.set(m.png, await doc.embedPng(m.png))
      s.draw(() => {
        if (m.kind === 'highlight') for (const b of m.boxes) page.drawRectangle({ x: b.x, y: up(b.y + b.h), width: b.w, height: b.h, color: paint(m.colour), blendMode: BlendMode.Multiply })
        else if (m.kind === 'pen') page.drawSvgPath(strokePath(m.points), { x: 0, y: s.height, borderColor: paint(m.colour), borderWidth: m.width, borderLineCap: LineCapStyle.Round })
        else if (m.kind === 'text') {
          for (const [n, line] of m.text.split('\n').entries()) if (line.trim()) page.drawText(line, { x: m.x, y: up(m.y + m.size * (BASE + n * LINE)), size: m.size, font: font!, color: paint(m.colour) })
        } else page.drawImage(pictures.get(m.png)!, { x: m.x, y: up(m.y + m.h), width: m.w, height: m.h })
      })
    }
    const signed = marks.some((m) => m.kind === 'picture')
    await ctx.output({ from: file, suffix: signed ? '-signed' : marks.length ? '-annotated' : '-filled' }, async (temp) => {
      if (!flatten) return savePdf(doc, temp)
      const open = join(ctx.tempDir, `filled-${randomUUID()}.pdf`)
      try {
        await savePdf(doc, open)
        await qpdf(ctx, ['--flatten-annotations=all', open, temp])
      } finally {
        await rm(open, { force: true })
      }
    })
  }
})
