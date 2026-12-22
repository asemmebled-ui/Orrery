import { randomUUID } from 'node:crypto'
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { z } from 'zod'
import { UserError, type BaseContext, type QueryAnswer } from '../shared/backend'
import type { PdfState, PdfSummary } from '../shared/pdf'

const damaged = (detail: string): UserError =>
  new UserError('This PDF could not be read.', 'It may be damaged, or not really a PDF. If it came from a download, try downloading it again.', detail)

/** Runs qpdf. The password goes through standard input, so other programs cannot see it. */
export async function qpdf(ctx: BaseContext, args: string[], password = '', onProgress?: (fraction: number) => void): Promise<string> {
  // A list file avoids the length limit Windows puts on commands.
  const list = join(ctx.tempDir, `qpdf-${randomUUID()}.txt`)
  await writeFile(list, ['--password-file=-', ...args].join('\n'))
  const r = await ctx.spawn('qpdf', [`@${list}`], {
    input: password,
    onLine: (line) => {
      const m = /write progress: (\d+)%/.exec(line)
      if (m) onProgress?.(Number(m[1]) / 100)
    }
  })
  // 3 means it worked but the file had small faults, which qpdf repaired.
  if (r.code !== 0 && r.code !== 3) throw damaged(r.stderr)
  return r.stdout
}

const LIMITS: readonly (readonly [RegExp, string])[] = [
  [/^print high resolution: not/m, 'printing'],
  [/^extract for any purpose: not/m, 'copying text'],
  [/^modify (?:anything|other): not/m, 'editing'],
  [/^modify forms: not/m, 'filling in forms']
]

export async function inspectPdf(ctx: BaseContext, path: string, password = ''): Promise<PdfState> {
  await stat(path)
  const opens = async (p: string): Promise<number> => (await ctx.spawn('qpdf', ['--requires-password', '--password-file=-', path], { input: p })).code
  let key = password
  let code = await opens(key)
  if (code === 0 && key) {
    // In a batch the password may belong to another file, so also try without one.
    if ((await opens('')) === 3) { key = ''; code = 3 }
  }
  if (code === 0) return { state: 'locked', opens: false, pages: null, limits: [], key: '' }
  const pages = Number(await qpdf(ctx, ['--show-npages', path], key))
  if (!Number.isInteger(pages) || pages < 1) throw damaged(`Page count: ${pages}`)
  if (code === 2) return { state: 'open', opens: true, pages, limits: [], key: '' }
  const about = await qpdf(ctx, ['--show-encryption', path], key)
  const needsPassword = key !== '' && (await opens('')) === 0
  return { state: needsPassword ? 'locked' : 'limited', opens: true, pages, limits: LIMITS.flatMap(([re, name]) => (re.test(about) ? [name] : [])), key }
}

export async function inspectQuery(ctx: BaseContext, input: unknown): Promise<QueryAnswer> {
  const { path, password } = z.object({ path: z.string(), password: z.string().max(500).default('') }).parse(input)
  const { state, opens, pages, limits } = await inspectPdf(ctx, path, password)
  return { data: { state, opens, pages, limits } satisfies PdfSummary }
}

/** Checks that a PDF opens without a password, and says what to do when it does not. */
export async function needOpen(ctx: BaseContext, file: string): Promise<PdfState & { pages: number }> {
  const s = await inspectPdf(ctx, file)
  if (s.state === 'locked' || s.pages === null) throw new UserError('This PDF is locked.', 'Remove its password with the Unlocker first, then use the unlocked copy.')
  return { ...s, pages: s.pages }
}

/** Opens a PDF for editing. qpdf rewrites it first, which repairs small faults and lifts limits. */
export async function openForEdit(ctx: BaseContext, file: string): Promise<PDFDocument> {
  await needOpen(ctx, file)
  const plain = join(ctx.tempDir, `plain-${randomUUID()}.pdf`)
  try {
    await qpdf(ctx, ['--decrypt', '--object-streams=disable', file, plain])
    return await PDFDocument.load(await readFile(plain, { signal: ctx.signal }), { updateMetadata: false })
  } catch (e) {
    if (ctx.signal.aborted || e instanceof UserError) throw e
    throw damaged(String(e))
  } finally {
    await rm(plain, { force: true })
  }
}

export const savePdf = async (doc: PDFDocument, to: string): Promise<void> => writeFile(to, await doc.save({ updateFieldAppearances: false, objectsPerTick: 200 }))
