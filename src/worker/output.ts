import { randomUUID } from 'node:crypto'
import { access, mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { UserError, type OutputSpec } from '../shared/backend'

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** Makes any text safe to use as a Windows file name, without an extension. */
export function safeName(text: string): string {
  const cleaned = text
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .trim()
  const short = [...cleaned].slice(0, 150).join('').replace(/[. ]+$/, '')
  if (!short) return 'file'
  return RESERVED.test(short.split('.')[0] ?? '') ? `_${short}` : short
}

export function outputName(spec: OutputSpec): { stem: string; ext: string } {
  const source = spec.name ?? basename(spec.from ?? 'file')
  const sourceExt = spec.name === undefined ? extname(source) : ''
  const stem = safeName((sourceExt ? source.slice(0, -sourceExt.length) : source) + (spec.suffix ?? ''))
  const ext = (spec.ext ?? sourceExt.slice(1)).toLowerCase().replace(/[^a-z0-9.]/g, '')
  return { stem, ext }
}

/** Makes a folder that did not exist before. */
export async function newFolder(dir: string, name: string): Promise<string> {
  try {
    await mkdir(dir, { recursive: true })
    for (let n = 1; ; n++) {
      const path = join(dir, `${safeName(name)}${n === 1 ? '' : ` (${n})`}`)
      try { await mkdir(path); return path } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e }
    }
  } catch (e) {
    throw describeWriteError(e, dir)
  }
}

export interface OutputEvents {
  reserved(temp: string, final: string): void
  committed(final: string): void
  released(final: string): void
}

/**
 * Claims a name that does not exist, lets `write` fill a temporary sibling, then moves it over the
 * claim. The claim uses exclusive create, so no existing file can ever be overwritten.
 */
export async function writeOutput(dir: string, spec: OutputSpec, write: (temp: string) => Promise<void>, events: OutputEvents, signal?: AbortSignal): Promise<string> {
  try {
    await mkdir(dir, { recursive: true })
  } catch (e) {
    throw new UserError('The output folder could not be created.', `Choose another output folder in Settings. Current folder: ${dir}`, String(e))
  }
  const { stem, ext } = outputName(spec)
  const dotExt = ext ? `.${ext}` : ''
  const temp = join(dir, `.orrery-${randomUUID()}${dotExt}`)
  let final: string
  for (let n = 1; ; n++) {
    final = join(dir, `${stem}${n === 1 ? '' : ` (${n})`}${dotExt}`)
    if (await exists(final)) continue
    try {
      const handle = await open(final, 'wx')
      await handle.close()
      break
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EEXIST') continue
      throw describeWriteError(e, dir)
    }
  }
  events.reserved(temp, final)
  try {
    await write(temp)
    signal?.throwIfAborted()
    const size = await stat(temp).then((s) => s.size, () => -1)
    if (size < 0 || (size === 0 && !spec.empty)) throw new UserError('The tool finished without producing a file.', 'Try different settings, or another input file.')
    await rename(temp, final)
    events.committed(final)
    return final
  } catch (e) {
    await rm(temp, { force: true }).catch(() => {})
    await rm(final, { force: true }).catch(() => {})
    events.released(final)
    throw describeWriteError(e, dir)
  }
}

/** Fills a folder under a temporary name, then gives it a name that did not exist before. */
export async function writeTree(dir: string, name: string, write: (temp: string) => Promise<void>, events: OutputEvents, signal?: AbortSignal): Promise<string> {
  const temp = join(dir, `.orrery-${randomUUID()}`)
  try {
    await mkdir(temp, { recursive: true })
  } catch (e) {
    throw describeWriteError(e, dir)
  }
  events.reserved(temp, temp)
  try {
    await write(temp)
    signal?.throwIfAborted()
    for (let n = 1; ; n++) {
      const final = join(dir, `${safeName(name)}${n === 1 ? '' : ` (${n})`}`)
      if (await exists(final)) continue
      // Windows never merges or replaces a folder in a rename, so a name taken meanwhile fails here.
      await rename(temp, final)
      events.released(temp)
      events.committed(final)
      return final
    }
  } catch (e) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
    events.released(temp)
    throw describeWriteError(e, dir)
  }
}

const exists = (p: string): Promise<boolean> => access(p).then(() => true, () => false)

function describeWriteError(e: unknown, dir: string): unknown {
  switch ((e as NodeJS.ErrnoException | null)?.code) {
    case 'ENOSPC':
      return new UserError('The drive is full.', 'Free some space, or choose an output folder on another drive.', String(e))
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return new UserError('Windows did not allow writing to the output folder.', `Choose another output folder in Settings. Current folder: ${dir}`, String(e))
    default:
      return e
  }
}
