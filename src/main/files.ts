import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, normalize } from 'node:path'
import { Readable } from 'node:stream'
import { AUDIO, IMAGE, VIDEO } from '../shared/extensions'
import type { FileInfo, FileKind } from '../shared/ipc'

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', pdf: 'application/pdf'
}

const kindOf = (ext: string): FileKind =>
  IMAGE.includes(ext) ? 'image' : VIDEO.includes(ext) ? 'video' : AUDIO.includes(ext) ? 'audio' : ext === 'pdf' ? 'pdf' : 'other'

/**
 * The files the interface may show. A file gets a token only after it was dropped, picked or produced
 * by a job, and the interface loads it by token, never by path.
 */
export class FileRegistry {
  private byToken = new Map<string, string>()
  private readonly salt = randomUUID()

  async describe(path: string): Promise<FileInfo> {
    const full = normalize(path)
    const info = await stat(full)
    if (info.isDirectory()) return { path: full, name: basename(full) || full, ext: '', size: 0, kind: 'folder', url: '' }
    if (!info.isFile()) throw new Error(`${basename(full)} is not a file or a folder.`)
    const token = createHash('sha256').update(this.salt + full.toLowerCase()).digest('hex').slice(0, 32)
    this.byToken.set(token, full)
    const ext = extname(full).slice(1).toLowerCase()
    // The time makes an edited file reload instead of coming from the cache.
    return { path: full, name: basename(full), ext, size: info.size, kind: kindOf(ext), url: `app://orrery/media/${token}?v=${Math.round(info.mtimeMs)}` }
  }

  async serve(token: string, request: Request): Promise<Response> {
    const path = this.byToken.get(token)
    if (!path) return new Response('Not found', { status: 404 })
    const size = await stat(path).then((s) => s.size, () => -1)
    if (size < 0) return new Response('Not found', { status: 404 })
    const headers = new Headers({
      'content-type': MIME[extname(path).slice(1).toLowerCase()] ?? 'application/octet-stream',
      'accept-ranges': 'bytes',
      // Only matters in development, where the interface comes from another origin. Tokens cannot be guessed.
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'accept-ranges, content-length, content-range',
      'x-content-type-options': 'nosniff',
      // An SVG or HTML file must never be able to run anything in the app's origin.
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    })
    const range = parseRange(request.headers.get('range'), size)
    if (range === 'invalid') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    const { start, end } = range ?? { start: 0, end: size - 1 }
    headers.set('content-length', String(Math.max(0, end - start + 1)))
    if (range) headers.set('content-range', `bytes ${start}-${end}/${size}`)
    const body = size === 0 ? null : (Readable.toWeb(createReadStream(path, { start, end })) as unknown as ReadableStream)
    return new Response(body, { status: range ? 206 : 200, headers })
  }
}

export function parseRange(header: string | null, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  return start >= size || start > end ? 'invalid' : { start, end }
}

export async function savePastedImage(dir: string, bytes: Uint8Array, what = 'Pasted'): Promise<string> {
  const png = [0x89, 0x50, 0x4e, 0x47].every((b, i) => bytes[i] === b)
  if (!png) throw new Error('The clipboard did not contain a readable image.')
  await mkdir(dir, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.')
  const path = join(dir, `${what} ${stamp} ${randomUUID().slice(0, 4)}.png`)
  await writeFile(path, bytes, { flag: 'wx' })
  return path
}
