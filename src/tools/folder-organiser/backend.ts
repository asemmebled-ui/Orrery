import { lstat, readdir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { plural } from '../../shared/format'
import { isUnsafeToSort } from '../../shared/guard'
import { runMoves, undoable, undoMoves } from '../../worker/moves'
import { folderFor, freeName, leaveAlone, sortOptions, type Loose } from './sort'

const ID = 'folder-organiser'
async function loose(dir: string): Promise<{ files: Loose[]; left: number }> {
  if (isUnsafeToSort(dir)) throw new UserError('Orrery will not sort this folder.', 'Windows or your programs keep files here, and moving them could break things. Choose a folder of your own, such as Downloads.')
  const info = await stat(dir).catch(() => null)
  if (!info?.isDirectory()) throw new UserError('This folder is no longer there.', 'Choose it again.')
  const files: Loose[] = []
  let left = 0
  for (const e of await readdir(dir, { withFileTypes: true })) {
    // Only loose files move. Folders are somebody's own order already.
    if (!e.isFile()) continue
    if (leaveAlone(e.name)) { left++; continue }
    const s = await lstat(join(dir, e.name)).catch(() => null)
    if (s) files.push({ name: e.name, size: s.size, at: s.mtimeMs })
  }
  return { files, left }
}

export default defineBackend({
  options: z.union([z.object({ undo: z.uuid() }), sortOptions]),
  queries: {
    look: async (_, input) => ({ data: await loose(z.object({ path: z.string() }).parse(input).path) }),
    history: async (ctx) => ({ data: await undoable(ctx, ID) })
  },
  async run(ctx) {
    if ('undo' in ctx.options) {
      ctx.title('Undo sorting')
      return { ...(await undoMoves(ctx, ID, ctx.options.undo, (f) => ctx.progress(f, 'Putting the files back'))), undone: true }
    }
    const { by } = ctx.options
    const dir = ctx.files[0]!
    const { files } = await loose(dir)
    if (!files.length) throw new UserError('There are no loose files to sort here.', 'Files that are already inside folders are left alone.')
    const taken = new Map<string, Set<string>>()
    const moves: { from: string; to: string }[] = []
    for (const f of files) {
      const folder = folderFor(f, by)
      if (!taken.has(folder)) taken.set(folder, new Set((await readdir(join(dir, folder)).catch(() => [] as string[])).map((n) => n.toLowerCase())))
      const name = freeName(f.name, taken.get(folder)!)
      taken.get(folder)!.add(name.toLowerCase())
      moves.push({ from: join(dir, f.name), to: join(dir, folder, name) })
    }
    ctx.title(`Sort ${basename(dir)}`)
    const id = await runMoves(ctx, ID, `${plural(moves.length, 'file')} sorted in ${basename(dir)}`, moves, (f) => ctx.progress(f, 'Moving'))
    return { id, count: moves.length, folders: taken.size }
  }
})
