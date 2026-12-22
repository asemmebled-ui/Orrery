import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import fontkit from '@pdf-lib/fontkit'
import { concatTransformationMatrix, popGraphicsState, pushGraphicsState, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib'
import { UserError } from '../shared/backend'

/** Fonts that come with Windows, tried in order until one has every letter. */
const FONTS: readonly (readonly [file: string, face?: string])[] = [
  ['segoeui.ttf'], ['arial.ttf'], ['YuGothM.ttc', 'YuGothic-Medium'], ['msgothic.ttc', 'MS-Gothic'], ['malgun.ttf'], ['msyh.ttc', 'MicrosoftYaHei'], ['Nirmala.ttc', 'NirmalaUI'], ['seguisym.ttf']
]
interface Face { hasGlyphForCodePoint(c: number): boolean }

/** Embeds a font that can write all of this text. Only the letters used are stored. */
export async function fontFor(doc: PDFDocument, text: string): Promise<PDFFont> {
  const letters = [...new Set([...text.replace(/\s/g, '')].map((c) => c.codePointAt(0)!))]
  for (const [file, face] of FONTS) {
    const bytes = await readFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'Fonts', file)).catch(() => null)
    if (!bytes) continue
    const create = (data: Uint8Array): ReturnType<typeof fontkit.create> => fontkit.create(data, face as string)
    try {
      if (!letters.every((c) => (create(bytes) as unknown as Face).hasGlyphForCodePoint(c))) continue
      doc.registerFontkit({ create })
      return await doc.embedFont(bytes, { subset: true })
    } catch { /* another version of this font: try the next */ }
  }
  throw new UserError('Some of these characters cannot be written into a PDF.', 'Emoji and rare symbols are the usual cause. Remove them and try again.')
}

export interface Sheet { width: number; height: number; draw(work: () => void): void }

/**
 * A page as people see it: turned the right way up, with 0,0 at the bottom left of the visible part.
 * Anything drawn inside `draw` uses those coordinates.
 */
export function sheet(doc: PDFDocument, page: PDFPage): Sheet {
  const box = page.getCropBox()
  const turn = ((page.getRotation().angle % 360) + 360) % 360
  const side = turn === 90 || turn === 270
  const [w, h] = [box.width, box.height]
  const m: [number, number, number, number, number, number] =
    turn === 90 ? [0, 1, -1, 0, box.x + w, box.y] : turn === 180 ? [-1, 0, 0, -1, box.x + w, box.y + h] : turn === 270 ? [0, -1, 1, 0, box.x, box.y + h] : [1, 0, 0, 1, box.x, box.y]
  let wrapped = false
  return {
    width: side ? h : w,
    height: side ? w : h,
    draw(work) {
      if (!wrapped) {
        // Whatever the page did to its own coordinates must not move what we add.
        const [open, close] = [pushGraphicsState(), popGraphicsState()].map((op) => doc.context.register(doc.context.contentStream([op])))
        page.node.normalize()
        page.node.wrapContentStreams(open!, close!)
        wrapped = true
      }
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m))
      work()
      page.pushOperators(popGraphicsState())
    }
  }
}
