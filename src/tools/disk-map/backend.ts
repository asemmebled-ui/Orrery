import { lstat, statfs } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { formatBytes } from '../../shared/format'
import { walk } from '../../worker/walk'
import type { Node } from './tree'

interface Dir { size: number; files: number; dirs: Map<string, Dir>; list: Node[] }
const fresh = (): Dir => ({ size: 0, files: 0, dirs: new Map(), list: [] })
/** Anything smaller than this share of the whole is drawn together with its neighbours. */
const SMALLEST = 0.0002
const MOST = 160

export default defineBackend({
  options: z.object({}),
  queries: {
    /** Drives that are here now, with their free space. */
    async drives() {
      const all = await Promise.all('CDEFGHIJKLMNOPQRSTUVWXYZAB'.split('').map(async (l) => { const path = `${l}:\\`; try { const s = await statfs(path); return s.blocks ? { path, size: s.blocks * s.bsize, free: s.bavail * s.bsize } : null } catch { return null } }))
      return { data: all.filter((d) => d !== null) }
    }
  },
  async run(ctx) {
    const root = resolve(ctx.files[0]!)
    if (!(await lstat(root).then((s) => s.isDirectory(), () => false))) throw new UserError('This folder is no longer there.', 'Choose it again.')
    ctx.title(root)
    const top = fresh()
    const base = root.endsWith(sep) ? root : root + sep
    const seen = new Set<string>()
    let [files, bytes, closed] = [0, 0, 0]
    const drive = root.length <= 3 ? await statfs(root).then((s) => (s.blocks - s.bfree) * s.bsize, () => 0) : 0
    const at = (parts: string[]): Dir[] => { const line = [top]; for (const p of parts) { let d = line.at(-1)!.dirs.get(p); if (!d) line.at(-1)!.dirs.set(p, (d = fresh())); line.push(d) } return line }
    await walk([root], ctx.signal, (f) => {
      if (f.links > 1) { const id = `${f.dev}:${f.ino}`; if (seen.has(id)) return; seen.add(id) }
      // A file kept only in the cloud takes no room here.
      const size = f.away ? 0 : f.size
      const parts = f.path.slice(base.length).split(sep)
      const name = parts.pop()!
      const line = at(parts)
      for (const d of line) { d.size += size; d.files++ }
      line.at(-1)!.list.push({ n: name, s: size, f: 1 })
      bytes += size
      if (++files % 2000 === 0) ctx.progress(drive ? Math.min(0.99, bytes / drive) : null, `${files.toLocaleString()} files, ${formatBytes(bytes)}`)
    }, (_, ok) => { if (!ok) closed++ })
    if (!files) throw new UserError('There is nothing in this folder.', closed ? 'Windows would not let Orrery look inside.' : 'Choose another one.')
    const least = top.size * SMALLEST
    const pack = (name: string, d: Dir): Node => {
      const all = [...[...d.dirs].map(([n, x]) => ({ n, s: x.size, f: x.files, d: x as Dir | null })), ...d.list.map((x) => ({ ...x, d: null }))].sort((a, b) => b.s - a.s)
      const kept = all.filter((x, i) => i < MOST && x.s >= least)
      const others = all.slice(kept.length)
      const c = kept.map((x): Node => (x.d ? pack(x.n, x.d) : { n: x.n, s: x.s, f: 1 }))
      if (others.length) c.push({ n: `${others.length.toLocaleString()} smaller ${others.length === 1 ? 'item' : 'items'}`, s: others.reduce((n, x) => n + x.s, 0), f: others.reduce((n, x) => n + x.f, 0), rest: true })
      return { n: name, s: d.size, f: d.files, c }
    }
    return { root, tree: pack(root, top), closed }
  }
})
