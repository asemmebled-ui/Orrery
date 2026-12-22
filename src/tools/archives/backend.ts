import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError, type BackendContext, type BaseContext } from '../../shared/backend'
import { formatBytes, plural } from '../../shared/format'
import { archiveOptions, badForZip, stemOf, whyBlocked, type ArchiveOptions, type Contents, type Entry } from './options'

const SHOWN = 3000
/** A file this much smaller than what it holds is almost certainly built to fill a disk. */
const BOMB = { ratio: 1000, size: 2e9 }

function explain(text: string): UserError {
  if (/wrong password|cannot open encrypted|enter password|break signaled/i.test(text)) return new UserError('The password is missing or wrong.', 'Type it exactly as it was set. Capitals count. Orrery cannot guess or remove it.', text)
  if (/no space|not enough space/i.test(text)) return new UserError('The drive is full.', 'Free some space, or choose an output folder on another drive.', text)
  if (/unsupported method/i.test(text)) return new UserError('This archive was packed in a way Orrery cannot read.', 'It may come from a newer program.', text)
  if (/cannot open the file as|is not archive|unexpected end|headers error|data error|crc failed|cannot open file/i.test(text)) return new UserError('This archive could not be read.', 'It may be damaged or only partly downloaded. Download it again if you can.', text)
  return new UserError('This archive could not be worked on.', 'Close any program that uses these files, then try again.', text)
}
/** The password travels over the program's input, so other programs cannot see it in the list of running ones. */
const seven = async (ctx: BaseContext, args: string[], password: string, times = 1, say?: (f: number) => void): Promise<string> => {
  const r = await ctx.spawn('7z', args, { input: `${`${password}\n`.repeat(times)}`, onLine: say && ((l) => { const m = /^\s*(\d{1,3})%/.exec(l.replace(/[\b]+/g, '')); if (m) say(Number(m[1]) / 100) }) })
  // 7-Zip only warns when it had to leave a file out. An archive with something missing is not a finished one.
  if (r.code === 1 && args[0] === 'a') throw new UserError('Some of these files could not be read, so nothing was packed.', 'Close the programs that are using them, then try again.', `${r.stderr}\n${r.stdout.slice(-3000)}`)
  if (r.code > 1) throw explain(`${r.stderr}\n${r.stdout.slice(-3000)}`)
  return r.stdout
}

async function list(ctx: BaseContext, file: string, password: string): Promise<{ entries: Entry[]; packed: number }> {
  const out = await seven(ctx, ['l', '-slt', '-sccUTF-8', '-bd', '--', file], password)
  const entries: Entry[] = []
  for (const block of out.slice(out.indexOf('\n----------')).split(/\r?\n\r?\n/)) {
    const f = new Map(block.split(/\r?\n/).flatMap((l) => { const i = l.indexOf(' = '); return i > 0 ? [[l.slice(0, i), l.slice(i + 3)] as const] : [] }))
    // Single files packed without a name, such as notes.gz, take theirs from the archive.
    const path = f.get('Path') ?? (f.has('Packed Size') ? stemOf(basename(file)) : undefined)
    if (path === undefined) continue
    const mode = f.get('Attributes') ?? ''
    const link = Boolean(f.get('Symbolic Link') || f.get('Hard Link') || f.get('Link')) || / l[rwx-]{9}/.test(` ${mode}`) || /^\S*L/.test(mode) || /reparse/i.test(mode)
    entries.push({ path, size: Number(f.get('Size')) || 0, folder: f.get('Folder') === '+' || /^\S*D/.test(mode), locked: f.get('Encrypted') === '+', at: (f.get('Modified') ?? '').slice(0, 16), blocked: whyBlocked(path, link) })
  }
  return { entries, packed: await stat(file).then((s) => s.size) }
}

/** Looks at every entry before anything is written, then unpacks only what stays inside the folder. */
async function unpack(ctx: BackendContext<ArchiveOptions>, file: string, dir: string, password: string, say: (f: number) => void): Promise<Entry[]> {
  const { entries, packed } = await list(ctx, file, password)
  const good = entries.filter((e) => !e.blocked)
  if (!good.length) throw new UserError(entries.length ? 'Nothing in this archive is safe to unpack.' : 'This archive is empty.', entries.length ? `${entries[0]!.blocked}. This is a known trick, so be careful with where it came from.` : 'There is nothing to take out.')
  const size = good.reduce((n, e) => n + e.size, 0)
  if (size > BOMB.size && size / Math.max(1, packed) > BOMB.ratio) throw new UserError('This archive looks like a trap.', `It is ${formatBytes(packed)} but claims to hold ${formatBytes(size)}, which would fill your drive. Orrery did not unpack it.`)
  const free = await statfs(dir).then((s) => s.bavail * s.bsize, () => Infinity)
  if (size > free) throw new UserError('There is not enough space to unpack this.', `It needs ${formatBytes(size)}, and ${formatBytes(free)} is free.`)
  const args = ['x', '-y', '-bsp1', '-bb0', '-sccUTF-8', '-snl-', '-snh-', '-spd', `-o${dir}`]
  if (good.length === entries.length) await seven(ctx, [...args, '--', file], password, 1, say)
  else {
    const names = join(ctx.tempDir, `names-${randomUUID()}.txt`)
    await writeFile(names, good.filter((e) => !e.folder).map((e) => e.path).join('\r\n'))
    await seven(ctx, [...args, '-scsUTF-8', `-i@${names}`, '--', file], password, 1, say)
  }
  await noLinks(dir)
  return entries.filter((e) => e.blocked)
}
/** A second look at what really arrived. */
async function noLinks(dir: string): Promise<void> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isSymbolicLink()) await rm(p, { force: true })
    else if (e.isDirectory()) await noLinks(p)
  }
}

export default defineBackend({
  options: archiveOptions,
  queries: {
    async look(ctx, input): Promise<{ data: Contents }> {
      const { path, password } = z.object({ path: z.string(), password: z.string().max(120).regex(/^[^\r\n]*$/) }).parse(input)
      try {
        const { entries, packed } = await list(ctx, path, password)
        const files = entries.filter((e) => !e.folder)
        return { data: { entries: entries.slice(0, SHOWN), more: Math.max(0, entries.length - SHOWN), files: files.length, size: files.reduce((n, e) => n + e.size, 0), packed, locked: files.some((e) => e.locked), sealed: false } }
      } catch (e) {
        if (e instanceof UserError && /password/.test(e.message) && !password) return { data: { entries: [], more: 0, files: 0, size: 0, packed: await stat(path).then((s) => s.size), locked: true, sealed: true } }
        throw e
      }
    }
  },
  async run(ctx) {
    const o = ctx.options
    if (o.make === 'pack') {
      if (badForZip(o.format, o.password)) throw new UserError('A ZIP password can only use plain English letters, numbers and signs.', 'Change the password, or choose 7z, which takes any.')
      const names = new Set<string>()
      for (const f of ctx.files) {
        await lstat(f)
        const n = basename(f).toLowerCase()
        if (names.has(n)) throw new UserError(`Two of these are called "${basename(f)}".`, 'Rename one, or pack them one at a time.')
        names.add(n)
      }
      const listFile = join(ctx.tempDir, `list-${randomUUID()}.txt`)
      await writeFile(listFile, ctx.files.join('\r\n'))
      const first = ctx.files[0]!
      const only = ctx.files.length === 1
      const name = o.name.trim() || (only ? ((await stat(first)).isDirectory() ? basename(first) : basename(first).replace(/\.[^.]+$/, '')) : basename(dirname(first)) || 'Archive')
      ctx.progress(0, 'Packing')
      await ctx.output({ name, ext: o.format }, async (temp) => {
        await seven(ctx, [
          'a', `-t${o.format}`, `-mx=${{ fast: 1, normal: 5, small: 9 }[o.level]}`, '-bsp1', '-bb0', '-sccUTF-8', '-scsUTF-8', '-ssw', '-xr!.orrery-*', ...(o.format === 'zip' ? ['-mcu=on'] : []),
          ...(o.password ? ['-p', ...(o.format === 'zip' ? ['-mem=AES256'] : [`-mhe=${o.hideNames ? 'on' : 'off'}`])] : []), temp, `@${listFile}`
        ], o.password, o.password ? 2 : 0, (f) => ctx.progress(f, `Packing ${plural(ctx.files.length, 'item')}`))
        // Proves it opens and every file inside is whole, before it is called finished.
        ctx.progress(null, 'Checking the archive')
        await seven(ctx, ['t', '-bd', '-sccUTF-8', '--', temp], o.password)
      })
      return
    }
    await ctx.eachFile(async (file, i) => {
      const total = ctx.files.length
      const say = (f: number): void => ctx.progress((i + f) / total, `Unpacking ${total > 1 ? `${i + 1} of ${total}` : basename(file)}`)
      say(0)
      const stem = stemOf(basename(file))
      // Extra room for a second layer, since a .tar.gz is one archive inside another.
      const stage = join(ctx.tempDir, `inner-${randomUUID()}`)
      const blocked: Entry[] = []
      let name = stem
      await ctx.tree(stem, async (dir) => {
        blocked.push(...await unpack(ctx, file, dir, o.password, (f) => say(f * 0.95)))
        const inside = await readdir(dir)
        if (inside.length === 1 && /\.tar$/i.test(inside[0]!) && /\.(t?gz|t?bz2?|tbz2|t?xz|zst)$/i.test(file)) {
          await mkdir(stage)
          await rename(join(dir, inside[0]!), join(stage, 'layer.tar')).catch(async () => { throw new UserError('The inner archive could not be opened.', 'Unpack the .tar file as a second step.') })
          blocked.push(...await unpack(ctx, join(stage, 'layer.tar'), dir, '', (f) => say(0.5 + f * 0.45)))
        }
        // An archive that already holds one folder of the same name does not need another around it.
        const top = await readdir(dir, { withFileTypes: true })
        if (top.length === 1 && top[0]!.isDirectory() && top[0]!.name.toLowerCase() === stem.toLowerCase()) {
          name = top[0]!.name
          const aside = `.orrery-${randomUUID()}`
          await rename(join(dir, name), join(dir, aside))
          for (const x of await readdir(join(dir, aside))) await rename(join(dir, aside, x), join(dir, x))
          await rm(join(dir, aside), { recursive: true })
        }
      })
      for (const b of blocked.slice(0, 20)) ctx.warn(b.path, `Not unpacked. ${b.blocked}.`)
      if (blocked.length > 20) ctx.warn('Others', `${blocked.length - 20} more were not unpacked for the same reasons.`)
      say(1)
    })
  }
})
