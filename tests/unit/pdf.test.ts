import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import merge from '../../src/tools/pdf-merge/backend'
import unlocker from '../../src/tools/pdf-unlocker/backend'
import { makePdf } from '../make'
import { ask, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const text = async (path: string): Promise<string[]> => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: new Uint8Array(await readFile(path)), verbosity: 0 })
  const doc = await task.promise
  const pages = await Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await (await doc.getPage(i + 1)).getTextContent()).items.map((t) => ('str' in t ? t.str : '')).join(' ')))
  await task.destroy()
  return pages
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery pdf 日本語 📄 '))
  await makePdf(at('plain 青い 海.pdf'), 'Blue', 3)
  await makePdf(at('second.pdf'), 'Second', 2, [600, 300])
  const encrypt = (to: string, user: string, bits: string): Promise<string> =>
    tool('qpdf/qpdf', ['--allow-weak-crypto', '--encrypt', user, 'owner', bits, '--print=none', '--extract=n', '--', at('plain 青い 海.pdf'), at(to)])
  await Promise.all([encrypt('locked 🔒.pdf', 'pä ss', '256'), encrypt('limited.pdf', '', '256'), encrypt('older.pdf', 'old', '128')])
  await writeFile(at('damaged.pdf'), (await readFile(at('second.pdf'))).subarray(0, 300))
  await writeFile(at('text.pdf'), 'this is not a pdf')
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('pdf unlocker', () => {
  it.each([['locked 🔒.pdf', 'pä ss'], ['locked 🔒.pdf', 'owner'], ['limited.pdf', ''], ['older.pdf', 'old']])('unlocks %s and keeps every page', async (name, password) => {
    const before = await hash(at(name))
    const r = await runIn(dir, unlocker, [at(name)], { password }, `out-${name}-${password}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual([name.replace('.pdf', '-unlocked.pdf')])
    expect(await tool('qpdf/qpdf', ['--show-encryption', r.outputs[0]!])).toContain('not encrypted')
    expect((await text(r.outputs[0]!)).map((t) => /Page \d/.exec(t)?.[0])).toEqual(['Page 1', 'Page 2', 'Page 3'])
    expect(await hash(at(name))).toBe(before)
  })
  it('explains what is wrong, and writes nothing', async () => {
    for (const [name, password, message] of [
      ['locked 🔒.pdf', '', 'This PDF needs its password.'], ['locked 🔒.pdf', 'nope', 'That password does not open this PDF.'], ['second.pdf', '', 'This PDF is not locked.'],
      ['damaged.pdf', '', 'This PDF could not be read.'], ['text.pdf', 'x', 'This PDF could not be read.'], ['gone.pdf', '', 'The file is no longer there.']
    ] as const) {
      const r = await runIn(dir, unlocker, [at(name)], { password }, 'bad')
      expect(r.end, name).toMatchObject({ type: 'failed', message })
      expect(JSON.stringify(r.sent)).not.toContain('nope')
      expect(r.made).toEqual([])
    }
  })
  it('uses one password for a mixed batch', async () => {
    const r = await runIn(dir, unlocker, [at('locked 🔒.pdf'), at('limited.pdf')], { password: 'pä ss' }, 'batch')
    expect(r.outputs).toHaveLength(2)
  })
  it('describes the protection without revealing the password', async () => {
    expect((await ask(dir, unlocker, 'inspect', { path: at('limited.pdf') })).data).toEqual({ state: 'limited', opens: true, pages: 3, limits: ['printing', 'copying text'] })
    expect((await ask(dir, unlocker, 'inspect', { path: at('locked 🔒.pdf') })).data).toEqual({ state: 'locked', opens: false, pages: null, limits: [] })
    expect((await ask(dir, unlocker, 'inspect', { path: at('locked 🔒.pdf'), password: 'pä ss' })).data).toEqual({ state: 'locked', opens: true, pages: 3, limits: ['printing', 'copying text'] })
  })
})

describe('pdf merge', () => {
  it('joins files in the order given', async () => {
    const files = [at('second.pdf'), at('plain 青い 海.pdf'), at('limited.pdf')]
    const before = await Promise.all(files.map(hash))
    const r = await runIn(dir, merge, files, { name: '' }, 'merged')
    expect(r.end).toMatchObject({ type: 'done', data: { pages: 8 } })
    expect(r.made).toEqual(['second-merged.pdf'])
    const pages = await text(r.outputs[0]!)
    expect(pages.map((t) => /^(\w+)/.exec(t)?.[1])).toEqual(['Second', 'Second', 'Blue', 'Blue', 'Blue', 'Blue', 'Blue', 'Blue'])
    expect(await Promise.all(files.map(hash))).toEqual(before)
  })
  it('uses the chosen name safely', async () => {
    const r = await runIn(dir, merge, [at('second.pdf'), at('plain 青い 海.pdf')], { name: '../星: 1.pdf' }, 'named')
    expect(r.made).toEqual(['.._星_ 1.pdf'])
  })
  it('names the file that stops it', async () => {
    const good = at('second.pdf')
    expect((await runIn(dir, merge, [good], {}, 'm')).end).toMatchObject({ message: 'Merging needs at least two PDFs.' })
    expect((await runIn(dir, merge, [good, at('locked 🔒.pdf')], {}, 'm')).end).toMatchObject({ message: 'locked 🔒.pdf is locked.' })
    const bad = await runIn(dir, merge, [good, at('damaged.pdf')], {}, 'm')
    expect(bad.end).toMatchObject({ message: 'damaged.pdf could not be read.' })
    expect(bad.made).toEqual([])
  })
  it('joins a very long list, and stops cleanly when cancelled', async () => {
    const many = await Promise.all(Array.from({ length: 60 }, async (_, i) => {
      const p = at(`a rather long file name to pass the command limit ${'x'.repeat(100)} ${i}.pdf`)
      await copyFile(at('second.pdf'), p)
      return p
    }))
    const stop = new AbortController()
    const running = runIn(dir, merge, many, {}, 'stopped', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 400)
    const r = await running
    expect(r.end.type).toBe('cancelled')
    expect(r.made).toEqual([])
    expect((await runIn(dir, merge, many, {}, 'long')).end).toMatchObject({ data: { pages: 120 } })
  }, 60_000)
})
