import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { UserError, type BaseContext } from '../shared/backend'
import { formatBytes } from '../shared/format'
import { MODELS, type ModelId, type ModelSpec } from '../shared/models'

export const modelsDir = (userBinDir: string): string => resolve(userBinDir, '..', 'models')
const sizeOf = (p: string): Promise<number> => stat(p).then((s) => s.size, () => 0)

export function modelReady(ctx: BaseContext, id: ModelId): boolean {
  const dir = join(modelsDir(ctx.userBinDir), id)
  return existsSync(join(dir, 'ready.json')) && existsSync(join(dir, MODELS[id].main))
}

export async function modelState(ctx: BaseContext, id: ModelId): Promise<{ ready: boolean; size: number; got: number }> {
  return { ready: modelReady(ctx, id), size: MODELS[id].size, got: Math.min(MODELS[id].size, await sizeOf(join(modelsDir(ctx.userBinDir), `${id}.part`))) }
}

/**
 * Makes sure a model is on this PC and returns its folder. The download picks up where it stopped,
 * and nothing is used before its checksum matches.
 */
export async function ensureModel(ctx: BaseContext, spec: ModelSpec, progress: (share: number, note: string) => void): Promise<string> {
  const root = modelsDir(ctx.userBinDir)
  const dir = join(root, spec.id)
  if (existsSync(join(dir, 'ready.json')) && existsSync(join(dir, spec.main))) return dir
  await mkdir(root, { recursive: true })
  const part = join(root, `${spec.id}.part`)
  try {
    await fetchPart(ctx, spec, part, progress)
    progress(1, 'Checking the download')
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(part, { signal: ctx.signal })) hash.update(chunk as Buffer)
    if (hash.digest('hex') !== spec.sha256) {
      await rm(part, { force: true })
      throw new UserError('The download did not match its checksum, so it was thrown away.', 'Try again. If it keeps happening, something on the network may be changing downloads.')
    }
    const fresh = join(root, `${spec.id}-${randomUUID()}`)
    await mkdir(fresh)
    try {
      if (spec.take) {
        const r = await ctx.spawn('7z', ['x', part, `-o${fresh}`, '-y', '-bd', '--', ...spec.take])
        if (r.code !== 0 || !existsSync(join(fresh, spec.main))) throw new UserError('The download could not be unpacked.', 'Check that the drive has free space, then try again.', r.stderr || r.stdout)
      } else await rename(part, join(fresh, spec.main))
      await writeFile(join(fresh, 'ready.json'), JSON.stringify({ name: spec.name, sha256: spec.sha256, from: spec.url }))
      await rm(dir, { recursive: true, force: true })
      await rename(fresh, dir)
    } finally {
      await rm(fresh, { recursive: true, force: true }).catch(() => {})
    }
    await rm(part, { force: true })
    return dir
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw new UserError('The drive is full.', `This needs ${formatBytes(spec.size)} on the drive that holds your Windows profile. The finished part is kept.`, String(e))
    throw e
  }
}

async function fetchPart(ctx: BaseContext, spec: ModelSpec, part: string, progress: (share: number, note: string) => void): Promise<void> {
  let got = await sizeOf(part)
  if (got > spec.size) { await rm(part, { force: true }); got = 0 }
  if (got === spec.size) return
  const lost = (e: unknown): UserError => new UserError('The download stopped.', 'Check your internet connection, then try again. It will carry on from where it was.', String(e))
  let r: Response
  try {
    r = await fetch(spec.url, { signal: ctx.signal, headers: got ? { range: `bytes=${got}-` } : {} })
  } catch (e) {
    if (ctx.signal.aborted) throw e
    throw new UserError('GitHub could not be reached.', 'Check your internet connection, then try again. This is only needed once.', String(e))
  }
  // A server that ignores the range sends everything again.
  if (got && r.status === 200) got = 0
  if (!r.ok || !r.body) throw new UserError('The model could not be downloaded.', 'Try again later.', `HTTP ${r.status}`)
  const file = await open(part, got ? 'a' : 'w')
  try {
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      ctx.signal.throwIfAborted()
      await file.write(chunk)
      got += chunk.length
      if (got > spec.size) break
      progress(got / spec.size, `Fetching ${spec.name}, ${formatBytes(got)} of ${formatBytes(spec.size)}`)
    }
  } catch (e) {
    if (ctx.signal.aborted || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
    throw lost(e)
  } finally {
    await file.close()
  }
  if (got !== spec.size) {
    if (got > spec.size) await rm(part, { force: true })
    throw got > spec.size ? new UserError('The download was not the expected file, so it was thrown away.', 'Try again later.') : lost(`${got} of ${spec.size} bytes`)
  }
}
