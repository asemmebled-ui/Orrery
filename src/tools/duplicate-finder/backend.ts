import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { resolve } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { formatBytes, plural } from '../../shared/format'
import { walk, type Found } from '../../worker/walk'
import type { Findings, Group } from './types'

const MOST = 3000
const START = 65_536

async function firstPart(path: string): Promise<string> {
  const f = await open(path, 'r')
  try { const { buffer, bytesRead } = await f.read(Buffer.alloc(START), 0, START, 0); return createHash('sha256').update(buffer.subarray(0, bytesRead)).digest('hex') } finally { await f.close() }
}
async function wholeFile(ctx: Pick<BaseContext, 'signal'>, path: string, onBytes: (n: number) => void = () => {}): Promise<string> {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 20, signal: ctx.signal }) as AsyncIterable<Buffer>) { h.update(chunk); onBytes(chunk.length) }
  return h.digest('hex')
}
/** Splits a list by a key and keeps the parts that still have more than one member. */
async function split<T>(list: T[], key: (t: T) => Promise<string | null>, lanes: number, signal: AbortSignal): Promise<T[][]> {
  const out = new Map<string, T[]>()
  let next = 0
  await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, async () => {
    while (next < list.length) {
      signal.throwIfAborted()
      const item = list[next++]!
      const k = await key(item).catch((e: unknown) => { if (signal.aborted) throw e; return null })
      if (k !== null) out.set(k, [...(out.get(k) ?? []), item])
    }
  }))
  return [...out.values()].filter((g) => g.length > 1)
}

export default defineBackend({
  options: z.object({ least: z.number().int().min(1).max(1e12) }),
  queries: {
    /** Looks again right before anything is removed: is each doomed file still the same as the one that stays? */
    async still(ctx, input) {
      const { pairs } = z.object({ pairs: z.array(z.object({ path: z.string(), keep: z.string(), hash: z.string() })).max(20_000) }).parse(input)
      const known = new Map<string, Promise<string>>()
      const hash = (p: string): Promise<string> => { if (!known.has(p)) known.set(p, wholeFile(ctx, p).catch(() => '')); return known.get(p)! }
      const safe: string[] = []
      for (const { path, keep, hash: want } of pairs) if (resolve(path).toLowerCase() !== resolve(keep).toLowerCase() && (await hash(keep)) === want && (await hash(path)) === want) safe.push(path)
      return { data: safe }
    }
  },
  async run(ctx): Promise<Findings> {
    const roots = [...new Set(ctx.files.map((f) => resolve(f)))]
    for (const r of roots) if (!(await lstat(r).then((s) => s.isDirectory(), () => false))) throw new UserError('One of these folders is no longer there.', 'Take it out of the list and add it again.', r)
    // A folder inside another chosen folder would be read twice.
    const tops = roots.filter((r) => !roots.some((o) => o !== r && r.toLowerCase().startsWith(`${o.toLowerCase().replace(/\\$/, '')}\\`)))
    const sizes = new Map<number, Found[]>()
    const seen = new Set<string>()
    let [looked, away, closed] = [0, 0, 0]
    ctx.progress(null, 'Looking through the folders')
    await walk(tops, ctx.signal, (f) => {
      looked++
      if (looked % 500 === 0) ctx.progress(null, `${looked.toLocaleString()} files found`)
      if (f.size < ctx.options.least) return
      if (f.away) return void away++
      // Two names for one file on the disk. Removing one would free nothing.
      if (f.links > 1) { const id = `${f.dev}:${f.ino}`; if (seen.has(id)) return; seen.add(id) }
      sizes.set(f.size, [...(sizes.get(f.size) ?? []), f])
    }, (_, ok) => { if (!ok) closed++ })
    const alike = [...sizes.values()].filter((g) => g.length > 1).flat()
    let n = 0
    const starts = await split(alike, async (f) => { const h = await firstPart(f.path); if (++n % 50 === 0) ctx.progress((n / alike.length) * 0.2, `Comparing ${plural(alike.length, 'file')} of equal size`); return `${f.size}:${h}` }, 8, ctx.signal)
    const rest = starts.flat()
    const total = rest.reduce((s, f) => s + f.size, 0)
    let read = 0
    const hashes = new Map<Found, string>()
    const same = await split(rest, async (f) => {
      const h = f.size <= START ? await firstPart(f.path) : await wholeFile(ctx, f.path, (b) => { read += b; ctx.progress(0.2 + 0.8 * Math.min(1, read / total), `Reading them in full, ${formatBytes(read)} of ${formatBytes(total)}`) })
      hashes.set(f, h)
      return `${f.size}:${h}`
    }, 3, ctx.signal)
    const groups = same.map((g): Group => ({ hash: hashes.get(g[0]!)!, size: g[0]!.size, files: g.map((f) => ({ path: f.path, at: f.at })).sort((a, b) => a.path.localeCompare(b.path)) })).sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1))
    return { groups: groups.slice(0, MOST), looked, away, closed, more: Math.max(0, groups.length - MOST) }
  }
})
