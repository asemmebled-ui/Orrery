import { open, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import ExifReader from 'exifreader'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { plural } from '../../shared/format'
import { runMoves, undoable, undoMoves } from '../../worker/moves'
import { nameProblem, type Item } from './rules'

const ID = 'bulk-renamer'
/** The day a photo was taken, read from the first part of the file. */
async function takenAt(path: string): Promise<number | null> {
  if (!/\.(jpe?g|heic|heif|tiff?|webp|png|avif)$/i.test(path)) return null
  const f = await open(path, 'r')
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(262_144), 0, 262_144, 0)
    const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(String(ExifReader.load(buffer.subarray(0, bytesRead)).DateTimeOriginal?.description ?? ''))
    return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!).getTime() : null
  } catch { return null } finally { await f.close() }
}

export default defineBackend({
  options: z.union([z.object({ undo: z.uuid() }), z.object({ names: z.array(z.object({ path: z.string(), to: z.string().max(260) })).min(1).max(20_000) })]),
  queries: {
    async look(_, input) {
      const { paths } = z.object({ paths: z.array(z.string()).max(20_000) }).parse(input)
      const items: Item[] = []
      for (let i = 0; i < paths.length; i += 32) items.push(...await Promise.all(paths.slice(i, i + 32).map(async (path) => ({ path, name: basename(path), at: await stat(path).then((s) => s.mtimeMs, () => 0), taken: await takenAt(path).catch(() => null) }))))
      return { data: items }
    },
    history: async (ctx) => ({ data: await undoable(ctx, ID) })
  },
  async run(ctx) {
    if ('undo' in ctx.options) {
      ctx.title('Undo a rename')
      return { ...(await undoMoves(ctx, ID, ctx.options.undo, (f) => ctx.progress(f, 'Putting the names back'))), undone: true }
    }
    const moves = ctx.options.names.map(({ path, to }) => {
      // The interface sends names, never places, so nothing can leave its folder.
      const problem = nameProblem(to)
      if (problem) throw new UserError(`"${to.slice(0, 60)}" cannot be used as a name.`, `${problem}. Nothing was changed.`)
      return { from: join(dirname(path), basename(path)), to: join(dirname(path), to) }
    }).filter((m) => m.from !== m.to)
    if (!moves.length) throw new UserError('Every file already has this name.', 'Change the pattern first.')
    ctx.title(`Rename ${plural(moves.length, 'file')}`)
    const first = moves[0]!
    const id = await runMoves(ctx, ID, `${basename(first.from)} became ${basename(first.to)}`, moves, (f) => ctx.progress(f, 'Renaming'))
    return { id, count: moves.length, moves }
  }
})
