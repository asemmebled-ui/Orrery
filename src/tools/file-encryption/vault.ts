import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { open, type FileHandle } from 'node:fs/promises'
import { UserError } from '../../shared/backend'

/**
 * A locked file, version 1. Everything here is standard: OpenSSL's scrypt turns the password into a key, and
 * AES-256-GCM protects each megabyte. The pieces are chained the way the published STREAM construction does it:
 * each one's nonce holds its place in line and whether it is the last, so pieces cannot be swapped, dropped or cut off.
 *
 *   header  "ORRERYV1", log2(N), r, p, 16 random bytes for the key, 7 random bytes for the nonces
 *   pieces  up to 1 MiB of ciphertext, each followed by its 16-byte tag
 *
 * The first piece begins with the file's own name, so the name is hidden too.
 */
const MAGIC = Buffer.from('ORRERYV1')
const HEADER = 34
const PIECE = 1 << 20
const TAG = 16
const COST = { logN: 17, r: 8, p: 1 }

const deriveKey = (password: string, salt: Buffer, { logN, r, p }: typeof COST): Promise<Buffer> => new Promise((done, fail) => {
  const N = 2 ** logN
  scrypt(password.normalize('NFC'), salt, 32, { N, r, p, maxmem: 256 * N * r }, (e, key) => (e ? fail(e) : done(key)))
})
const nonce = (prefix: Buffer, n: number, last: boolean): Buffer => { const b = Buffer.alloc(12); prefix.copy(b); b.writeUInt32BE(n, 7); b[11] = last ? 1 : 0; return b }

async function fill(f: FileHandle, into: Buffer, at: number): Promise<number> {
  let got = 0
  while (got < into.length) { const { bytesRead } = await f.read(into, got, into.length - got, at + got); if (!bytesRead) break; got += bytesRead }
  return got
}

export async function lock(from: string, to: string, name: string, password: string, signal: AbortSignal, say: (f: number) => void): Promise<void> {
  const [salt, prefix] = [randomBytes(16), randomBytes(7)]
  const header = Buffer.concat([MAGIC, Buffer.from([COST.logN, COST.r, COST.p]), salt, prefix])
  const key = await deriveKey(password, salt, COST)
  const [src, out] = [await open(from, 'r'), await open(to, 'wx')]
  try {
    const { size } = await src.stat()
    const label = Buffer.from(name, 'utf8')
    const intro = Buffer.alloc(2 + label.length)
    intro.writeUInt16BE(label.length)
    label.copy(intro, 2)
    const total = intro.length + size
    if (total / PIECE > 2 ** 32 - 1) throw new UserError('This file is too large to lock.', 'Split it with the Archives tool first.')
    await out.write(header)
    for (let at = 0, n = 0; ; n++) {
      signal.throwIfAborted()
      const plain = Buffer.alloc(Math.min(PIECE, total - at))
      const head = at === 0 ? intro.copy(plain) : 0
      if ((await fill(src, plain.subarray(head), Math.max(0, at - intro.length))) !== plain.length - head) throw new UserError('This file changed while it was being locked.', 'Close the program that is using it, then try again.')
      at += plain.length
      const last = at >= total
      const c = createCipheriv('aes-256-gcm', key, nonce(prefix, n, last))
      c.setAAD(header)
      await out.write(Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]))
      say(at / total)
      if (last) break
    }
    await out.sync()
  } finally {
    key.fill(0)
    await src.close()
    await out.close()
  }
}

export async function isLocked(file: string): Promise<boolean> {
  const f = await open(file, 'r')
  try { const b = Buffer.alloc(MAGIC.length); await fill(f, b, 0); return b.equals(MAGIC) } finally { await f.close() }
}

/** Unlocks into a file and answers with the original name. Throws before the end if a single byte was changed. */
export async function unlock(from: string, to: string, password: string, signal: AbortSignal, say: (f: number) => void): Promise<string> {
  const src = await open(from, 'r')
  let out: FileHandle | null = null
  let key: Buffer | null = null
  try {
    const header = Buffer.alloc(HEADER)
    if ((await fill(src, header, 0)) !== HEADER || !header.subarray(0, MAGIC.length).equals(MAGIC)) throw new UserError('This is not a file Orrery locked.', 'Files locked by other programs need the program that made them.')
    const [logN, r, p] = [header[8]!, header[9]!, header[10]!]
    // A forged header could otherwise ask for all the memory there is.
    if (logN < 14 || logN > 20 || r < 1 || r > 16 || p < 1 || p > 4) throw new UserError('This locked file is damaged.', 'Its first bytes have been changed. Try another copy.')
    const { size } = await src.stat()
    const body = size - HEADER
    if (body < TAG + 2) throw new UserError('This locked file is damaged.', 'Part of it is missing. Try another copy.')
    key = await deriveKey(password, header.subarray(11, 27), { logN, r, p })
    out = await open(to, 'wx')
    let name = ''
    for (let at = 0, n = 0; at < body; n++) {
      signal.throwIfAborted()
      const piece = Buffer.alloc(Math.min(PIECE + TAG, body - at))
      await fill(src, piece, HEADER + at)
      at += piece.length
      if (piece.length < TAG) throw new UserError('This locked file is damaged.', 'Part of it is missing. Try another copy.')
      const d = createDecipheriv('aes-256-gcm', key, nonce(header.subarray(27, 34), n, at >= body), { authTagLength: TAG })
      d.setAAD(header)
      d.setAuthTag(piece.subarray(piece.length - TAG))
      let plain: Buffer
      try { plain = Buffer.concat([d.update(piece.subarray(0, piece.length - TAG)), d.final()]) } catch {
        throw n === 0 ? new UserError('That password does not open this file.', 'Check capitals and the keyboard language. If you are sure it is right, the file may be damaged.') : new UserError('This locked file is damaged.', 'Something changed it or cut it short after it was locked, so none of it was saved. Try another copy.')
      }
      if (n === 0) {
        const end = 2 + plain.readUInt16BE(0)
        if (end > plain.length) throw new UserError('This locked file is damaged.', 'Try another copy.')
        name = plain.toString('utf8', 2, end)
        plain = plain.subarray(end)
      }
      await out.write(plain)
      say(at / body)
    }
    return name
  } finally {
    key?.fill(0)
    await src.close()
    await out?.close()
  }
}
