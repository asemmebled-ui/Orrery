import { createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { crc32, gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import archives from '../../src/tools/archives/backend'
import { stemOf, whyBlocked, type Contents } from '../../src/tools/archives/options'
import vault from '../../src/tools/file-encryption/backend'
import { ask, hash, runIn } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
const put = (n: string, body: string | Buffer): string => { mkdirSync(join(at(n), '..'), { recursive: true }); writeFileSync(at(n), body); return at(n) }
const tree = (top: string): Record<string, string> => Object.fromEntries(readdirSync(top, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [relative(top, join(e.parentPath, e.name)), readFileSync(join(e.parentPath, e.name), 'utf8')] as const).sort())
const PACK = { make: 'pack', format: 'zip', level: 'normal', password: '', hideNames: false, name: '' }
const OPEN = { make: 'open', password: '' }
const run = (files: string[], o: object, out: string, signal?: AbortSignal, watch?: Parameters<typeof runIn>[6]) => runIn(dir, archives, files, o, out, signal, watch)

/** A ZIP written by hand, so it can say things no honest program would write. */
function zip(files: { name: string; body: string; claims?: number }[]): Buffer {
  const parts: Buffer[] = []
  const index: Buffer[] = []
  let offset = 0
  for (const f of files) {
    const [name, body] = [Buffer.from(f.name), Buffer.from(f.body)]
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0); common.writeUInt16LE(0x800, 2); common.writeUInt16LE(f.claims ? 8 : 0, 4); common.writeUInt32LE(crc32(body), 10); common.writeUInt32LE(body.length, 14); common.writeUInt32LE(f.claims ?? body.length, 18); common.writeUInt16LE(name.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, name, body])
    const entry = Buffer.alloc(16)
    entry.writeUInt32LE(offset, 12)
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, entry.subarray(2), name]))
    parts.push(local)
    offset += local.length
  }
  const central = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, central, end])
}
function tar(files: { name: string; body?: string; link?: string }[]): Buffer {
  const out = files.flatMap(({ name, body = '', link }) => {
    const h = Buffer.alloc(512)
    h.write(name, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116); h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write(link ? '2' : '0', 156); h.write(link ?? '', 157); h.write('ustar\x0000', 257, 'latin1')
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148)
    const b = Buffer.alloc(Math.ceil(body.length / 512) * 512)
    b.write(body)
    return [h, b]
  })
  return Buffer.concat([...out, Buffer.alloc(1024)])
}
/** RAR's own packer is not free, but storing without packing is simple enough to write out. */
function rar(name: string, body: string): Buffer {
  const sealed = (b: Buffer): Buffer => { const c = Buffer.alloc(2); c.writeUInt16LE(crc32(b) & 0xffff); return Buffer.concat([c, b]) }
  const n = Buffer.from(name)
  const h = Buffer.alloc(30)
  h[0] = 0x74; h.writeUInt16LE(0x8000, 1); h.writeUInt16LE(32 + n.length, 3); h.writeUInt32LE(body.length, 5); h.writeUInt32LE(body.length, 9); h[13] = 2; h.writeUInt32LE(crc32(Buffer.from(body)), 14); h.writeUInt32LE(0x5a000000, 18); h[22] = 20; h[23] = 0x30; h.writeUInt16LE(n.length, 24); h.writeUInt32LE(32, 26)
  return Buffer.concat([Buffer.from('526172211a0700', 'hex'), sealed(Buffer.from('7300000d00000000000000', 'hex')), sealed(Buffer.concat([h, n])), Buffer.from(body), Buffer.from('c43d7b00400700', 'hex')])
}

beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'orrery pack 日本語 📦 ')) })
afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

describe('archives', () => {
  it('packs files and folders and gets every byte back', async () => {
    put('trip 旅/a 🌅.txt', 'dawn'); put('trip 旅/deep/b.txt', 'harbour'); put('trip 旅/empty.txt', ''); put('loose [1].txt', 'loose')
    const before = [tree(at('trip 旅')), await hash(at('loose [1].txt'))]
    for (const [format, password, hideNames] of [['zip', '', false], ['7z', '', false], ['zip', 'tide "x" %', false], ['7z', 'tide "港" %', true]] as const) {
      const id = `${format}${password ? '-locked' : ''}`
      const p = await run([at('trip 旅'), at('loose [1].txt')], { ...PACK, format, password, hideNames, name: 'My trip' }, `pack-${id}`)
      expect(p.end, id).toMatchObject({ type: 'done' })
      expect(p.made).toEqual([`My trip.${format}`])
      const look = (await ask(dir, archives, 'look', { path: p.outputs[0]!, password: '' })).data as Contents
      expect(look, id).toMatchObject(password && hideNames ? { sealed: true, entries: [] } : { sealed: false, files: 4, locked: Boolean(password) })
      if (password) {
        expect((await run(p.outputs, OPEN, `no-${id}`)).end, id).toMatchObject({ type: 'failed', message: 'The password is missing or wrong.' })
        const wrong = await run(p.outputs, { ...OPEN, password: 'nope' }, `no-${id}`)
        expect([wrong.end.type, wrong.made]).toEqual(['failed', []])
      }
      const o = await run(p.outputs, { ...OPEN, password }, `open-${id}`)
      expect(o.end, id).toMatchObject({ type: 'done' })
      expect(tree(join(o.outputDir, 'My trip')), id).toEqual({ 'loose [1].txt': 'loose', 'trip 旅\\a 🌅.txt': 'dawn', 'trip 旅\\deep\\b.txt': 'harbour', 'trip 旅\\empty.txt': '' })
    }
    expect((await run([at('trip 旅')], { ...PACK, password: '港' }, 'no')).end).toMatchObject({ message: 'A ZIP password can only use plain English letters, numbers and signs.' })
    expect([tree(at('trip 旅')), await hash(at('loose [1].txt'))]).toEqual(before)
    // One folder of the same name is not wrapped in another.
    const one = await run([at('trip 旅')], PACK, 'one')
    expect(tree((await run(one.outputs, OPEN, 'one open')).outputDir)).toHaveProperty(['trip 旅\\deep\\b.txt'])
  }, 60_000)
  it('knows every way out of a folder', () => {
    for (const p of ['../x', '..\\x', 'a/../../x', '/etc/x', '\\x', 'C:\\x', 'c:x', '\\\\server\\x', 'a/.. /x', 'a/..', 'ok.txt:hidden', 'a/NUL', 'com1.txt', '...../../x']) expect(whyBlocked(p, false), p).not.toBeNull()
    for (const p of ['a/b.txt', '..hidden/x', 'a..b', 'x...', 'console/log.txt', '港/🌅.txt', '.env']) expect(whyBlocked(p, false), p).toBeNull()
    expect(whyBlocked('fine.txt', true)).toMatch(/link/)
    expect(['a.tar.gz', 'b.tgz', 'photos.v2.zip', 'big.part01.rar', 'x'].map(stemOf)).toEqual(['a', 'b', 'photos.v2', 'big', 'x'])
  })
  it('unpacks only what stays inside, and says what it left out', async () => {
    const evil = [put('evil.zip', zip([{ name: 'good.txt', body: 'fine' }, { name: '../escaped.txt', body: 'bad' }, { name: 'C:\\orrery-escaped.txt', body: 'bad' }, { name: 'sub/../../../escaped2.txt', body: 'bad' }])), put('evil.tar', tar([{ name: 'good.txt', body: 'fine' }, { name: '../escaped.txt', body: 'bad' }, { name: 'door', link: 'C:/Windows' }, { name: '/abs.txt', body: 'bad' }]))]
    for (const f of evil) {
      const r = await run([f], OPEN, `evil/${f.slice(-3)}`)
      expect(r.end, f).toMatchObject({ type: 'done' })
      expect(tree(r.outputDir), f).toEqual({ 'evil\\good.txt': 'fine' })
      expect(r.sent.filter((m) => m.type === 'warning')).toHaveLength(3)
    }
    expect(readdirSync(dir).filter((n) => /escaped/.test(n))).toEqual([])
    expect(readdirSync(at('evil'))).toEqual(['tar', 'zip'])
    const all = await run([put('all bad.zip', zip([{ name: '../x.txt', body: 'bad' }]))], OPEN, 'bad')
    expect([all.end, all.made]).toEqual([expect.objectContaining({ message: 'Nothing in this archive is safe to unpack.' }), []])
  }, 30_000)
  it('refuses a bomb before writing a byte', async () => {
    const r = await run([put('bomb.zip', zip([{ name: 'zeros', body: 'x'.repeat(400), claims: 4_000_000_000 }]))], OPEN, 'bomb')
    expect(r.end).toMatchObject({ type: 'failed', message: 'This archive looks like a trap.' })
    expect(r.made).toEqual([])
  })
  it('opens RAR, and both layers of a .tar.gz', async () => {
    const a = await run([put('old.rar', rar('notes.txt', 'from a RAR'))], OPEN, 'rar')
    expect(tree(a.outputDir)).toEqual({ 'old\\notes.txt': 'from a RAR' })
    const b = await run([put('source.tar.gz', gzipSync(tar([{ name: 'src/main.c', body: 'int main;' }, { name: '../out.c', body: 'bad' }])))], OPEN, 'gz')
    expect(tree(b.outputDir)).toEqual({ 'source\\src\\main.c': 'int main;' })
    expect(b.sent.filter((m) => m.type === 'warning')).toHaveLength(1)
  }, 30_000)
  it('explains damaged files, and leaves nothing behind when stopped', async () => {
    const good = await run([put('noise.bin', randomBytes(30_000_000))], { ...PACK, format: '7z', level: 'fast' }, 'noise')
    const cut = await run([put('cut.7z', readFileSync(good.outputs[0]!).subarray(0, 9_000_000)), put('letter.zip', 'Dear diary')], OPEN, 'cut')
    expect([cut.end.type, cut.made]).toEqual(['failed', []])
    for (const [files, o] of [[[at('noise.bin')], { ...PACK, format: '7z', level: 'small' }], [good.outputs, OPEN]] as const) {
      const stop = new AbortController()
      const r = await run([...files], o, `stopped-${o.make}`, stop.signal, (m) => { if (m.type === 'reserved') setTimeout(() => stop.abort(new Error('Cancelled')), 60) })
      expect([r.end.type, r.made], o.make).toEqual(['cancelled', []])
    }
  }, 60_000)
})

describe('file encryption', () => {
  const KEY = 'correct 港 horse battery'
  const lock = async (name: string, out: string) => (await runIn(dir, vault, [at(name)], { make: 'lock', password: KEY }, out)).outputs[0]!
  const unlock = (f: string, out: string, password = KEY) => runIn(dir, vault, [f], { make: 'unlock', password }, out)
  it('locks and unlocks files of every awkward size, name included', async () => {
    const MiB = 1 << 20
    for (const [i, size] of [0, 1, MiB - 20, MiB, 3 * MiB + 7].entries()) {
      const name = `秘密 ${i} 🔐.TXT`
      put(name, randomBytes(size))
      const before = await hash(at(name))
      const f = await lock(name, `locked${i}`)
      expect(f).toMatch(/\.orrery$/)
      const raw = readFileSync(f)
      expect(raw.includes(Buffer.from(`秘密 ${i}`)), 'the name inside is hidden').toBe(false)
      const r = await unlock(put(`renamed${i}.orrery`, raw), `open${i}`)
      expect(r.end, String(size)).toMatchObject({ type: 'done' })
      expect(r.made).toEqual([`秘密 ${i} 🔐.txt`])
      expect(await hash(r.outputs[0]!)).toBe(before)
      expect(await hash(at(name))).toBe(before)
    }
  }, 60_000)
  it('never makes the same locked file twice, and follows the published recipe', async () => {
    put('plan.txt', 'meet at the lighthouse')
    const [a, b] = [readFileSync(await lock('plan.txt', 'twice')), readFileSync(await lock('plan.txt', 'twice'))]
    expect(a.equals(b)).toBe(false)
    expect(a.subarray(0, 8).toString()).toBe('ORRERYV1')
    expect([...a.subarray(8, 11)]).toEqual([17, 8, 1])
    // Opened here step by step with nothing of Orrery's own, as anyone could from the description.
    const key = scryptSync(KEY, a.subarray(11, 27), 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 })
    const d = createDecipheriv('aes-256-gcm', key, Buffer.concat([a.subarray(27, 34), Buffer.from([0, 0, 0, 0, 1])]))
    d.setAAD(a.subarray(0, 34)); d.setAuthTag(a.subarray(-16))
    expect(Buffer.concat([d.update(a.subarray(34, -16)), d.final()]).subarray(2).toString()).toBe('plan.txtmeet at the lighthouse')
  })
  it('notices any change at all, and then saves nothing', async () => {
    put('big.bin', randomBytes(2_600_000))
    const f = readFileSync(await lock('big.bin', 'tamper'))
    const P = (1 << 20) + 16
    const flip = (i: number): Buffer => { const b = Buffer.from(f); b[i]! ^= 1; return b }
    const cases: [string, Buffer][] = [['first byte of data', flip(34)], ['middle', flip(1_500_000)], ['last tag', flip(f.length - 1)], ['salt', flip(12)], ['nonce', flip(30)], ['cut at a piece', f.subarray(0, 34 + P)], ['cut anywhere', f.subarray(0, 1_900_000)], ['added to', Buffer.concat([f, randomBytes(40)])], ['pieces swapped', Buffer.concat([f.subarray(0, 34), f.subarray(34 + P, 34 + 2 * P), f.subarray(34, 34 + P), f.subarray(34 + 2 * P)])], ['a piece missing', Buffer.concat([f.subarray(0, 34), f.subarray(34 + P)])], ['costs changed', flip(8)], ['only a header', f.subarray(0, 34)]]
    for (const [name, body] of cases) {
      const r = await unlock(put('changed.orrery', body), 'changed')
      expect(r.end, name).toMatchObject({ type: 'failed' })
      expect(r.made, name).toEqual([])
    }
    const wrong = await unlock(put('fine.orrery', f), 'changed', 'correct 港 horse batterY')
    expect(wrong.end).toMatchObject({ message: 'That password does not open this file.' })
    const greedy = Buffer.from(f); greedy[8] = 40
    expect((await unlock(put('greedy.orrery', greedy), 'changed')).end).toMatchObject({ message: 'This locked file is damaged.' })
  }, 60_000)
  it('refuses weak passwords, strangers and locking twice, and stops cleanly', async () => {
    put('a.txt', 'a')
    expect((await runIn(dir, vault, [at('a.txt')], { make: 'lock', password: 'short' }, 'no')).end).toMatchObject({ message: 'This password is too short.' })
    expect((await unlock(at('a.txt'), 'no')).end).toMatchObject({ message: 'This is not a file Orrery locked.' })
    const f = await lock('a.txt', 'again')
    expect((await runIn(dir, vault, [f], { make: 'lock', password: KEY }, 'no')).end).toMatchObject({ message: 'This file is already locked.' })
    const stop = new AbortController()
    put('long.bin', randomBytes(20_000_000))
    const r = await runIn(dir, vault, [at('long.bin')], { make: 'lock', password: KEY }, 'stopped', stop.signal, (m) => { if (m.type === 'progress' && (m.fraction ?? 0) > 0.1) stop.abort(new Error('Cancelled')) })
    expect([r.end.type, r.made]).toEqual(['cancelled', []])
  }, 30_000)
})
