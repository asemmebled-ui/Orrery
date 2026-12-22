import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { UserError, type BaseContext } from '../shared/backend'

/**
 * Renaming and moving are the only things Orrery does to a person's own files, so they follow strict rules:
 * nothing is ever overwritten, the whole plan is written down before the first file moves, a failure puts
 * back what was already moved, and the plan can be undone later.
 */
export interface Move { from: string; to: string }
const journalSchema = z.object({ id: z.string(), tool: z.string(), at: z.number(), title: z.string(), moves: z.array(z.object({ from: z.string(), to: z.string() })), folders: z.array(z.string()), undone: z.boolean() })
type Journal = z.infer<typeof journalSchema>
export type Undoable = Pick<Journal, 'id' | 'at' | 'title'> & { count: number }
const KEEP = 40

const dirOf = (ctx: BaseContext): string => join(ctx.userBinDir, '..', 'undo')
const key = (p: string): string => p.toLowerCase()
const there = (p: string): Promise<boolean> => lstat(p).then(() => true, () => false)

/** Finds every reason a plan cannot work before anything is touched. */
export async function checkMoves(moves: Move[]): Promise<void> {
  const sources = new Set(moves.map((m) => key(m.from)))
  const targets = new Set<string>()
  for (const { from, to } of moves) {
    if (!(await there(from))) throw new UserError(`"${basename(from)}" is no longer there.`, 'It may have been moved or renamed since you added it. Nothing was changed.')
    if (targets.has(key(to))) throw new UserError(`Two files would both be called "${basename(to)}".`, 'Add a number to the pattern. Nothing was changed.')
    targets.add(key(to))
    if (!sources.has(key(to)) && (await there(to))) throw new UserError(`There is already a file called "${basename(to)}".`, 'Choose another name. Nothing was changed.')
    if (to.length > 259) throw new UserError(`"${basename(to).slice(0, 40)}…" would make a path too long for Windows.`, 'Use shorter names. Nothing was changed.')
  }
}

export async function runMoves(ctx: BaseContext, tool: string, title: string, moves: Move[], say: (f: number) => void): Promise<string> {
  await checkMoves(moves)
  const folders: string[] = []
  for (const dir of new Set(moves.map((m) => dirname(m.to)))) if (!(await there(dir))) folders.push(dir)
  const journal: Journal = { id: randomUUID(), tool, at: Date.now(), title, moves, folders, undone: false }
  await mkdir(dirOf(ctx), { recursive: true })
  const file = join(dirOf(ctx), `${journal.at}-${journal.id}.json`)
  await writeFile(file, JSON.stringify(journal), { flag: 'wx' })
  try {
    await perform(ctx, moves, folders, say)
  } catch (e) {
    await rm(file, { force: true })
    throw e
  }
  const old = (await readdir(dirOf(ctx))).filter((n) => n.endsWith('.json')).sort()
  for (const n of old.slice(0, Math.max(0, old.length - KEEP))) await rm(join(dirOf(ctx), n), { force: true })
  return journal.id
}

async function perform(ctx: BaseContext, moves: Move[], folders: string[], say: (f: number) => void): Promise<void> {
  const sources = new Set(moves.map((m) => key(m.from)))
  // Names that swap, or change only their capitals, go through a name of their own first.
  const knotted = moves.filter((m) => sources.has(key(m.to)))
  const done: Move[] = []
  const step = async (from: string, to: string): Promise<void> => {
    ctx.signal.throwIfAborted()
    // Windows would replace a file without asking, so this looks again right before each one.
    if (await there(to)) throw new UserError(`"${basename(to)}" appeared while the files were being moved.`, 'Everything was put back as it was. Try again.')
    await rename(from, to)
    done.push({ from, to })
  }
  try {
    for (const dir of folders) await mkdir(dir, { recursive: true })
    const parked = new Map<string, string>()
    for (const m of knotted) {
      const aside = join(dirname(m.from), `.orrery-${randomUUID()}`)
      await step(m.from, aside)
      parked.set(m.from, aside)
    }
    let n = 0
    for (const m of moves) {
      await step(parked.get(m.from) ?? m.from, m.to)
      say(++n / moves.length)
    }
  } catch (e) {
    const stuck: string[] = []
    for (const m of done.reverse()) await rename(m.to, m.from).catch(() => stuck.push(m.to))
    await dropEmpty(folders)
    if (stuck.length) throw new UserError('Some files could not be put back.', `Look for them here: ${stuck.slice(0, 5).join(', ')}`, String(e))
    if (ctx.signal.aborted || e instanceof UserError) throw e
    const code = (e as NodeJS.ErrnoException).code
    throw new UserError(code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'Windows would not let one of the files be moved.' : 'One of the files could not be moved.', 'Everything was put back as it was. Close any program that has these files open, then try again.', String(e))
  }
}

/** Only ever removes folders with nothing in them. */
async function dropEmpty(folders: string[]): Promise<void> {
  for (const f of [...folders].sort((a, b) => b.length - a.length)) await rmdir(f).catch(() => {})
}

async function readAll(ctx: BaseContext): Promise<{ file: string; journal: Journal }[]> {
  const names = (await readdir(dirOf(ctx)).catch(() => [] as string[])).filter((n) => n.endsWith('.json')).sort().reverse()
  const all = await Promise.all(names.map(async (n) => {
    const file = join(dirOf(ctx), n)
    try { return { file, journal: journalSchema.parse(JSON.parse(await readFile(file, 'utf8'))) } } catch { return null }
  }))
  return all.filter((x) => x !== null)
}
export const undoable = async (ctx: BaseContext, tool: string): Promise<Undoable[]> =>
  (await readAll(ctx)).filter(({ journal: j }) => j.tool === tool && !j.undone).slice(0, 8).map(({ journal: j }) => ({ id: j.id, at: j.at, title: j.title, count: j.moves.length }))

/** Puts files back where they were. Files that have since gone are skipped and counted. */
export async function undoMoves(ctx: BaseContext, tool: string, id: string, say: (f: number) => void): Promise<{ back: number; gone: number }> {
  const found = (await readAll(ctx)).find(({ journal: j }) => j.id === id && j.tool === tool && !j.undone)
  if (!found) throw new UserError('That can no longer be undone.', 'It was undone already, or is too old.')
  const { file, journal } = found
  const left: Move[] = []
  for (const m of journal.moves) if (await there(m.to)) left.push({ from: m.to, to: m.from })
  if (!left.length) throw new UserError('None of these files are where they were put.', 'They have been moved or renamed again since.')
  const missing = left.map((m) => dirname(m.to))
  const folders: string[] = []
  for (const d of new Set(missing)) if (!(await there(d))) folders.push(d)
  await checkMoves(left)
  await perform(ctx, left, folders, say)
  await dropEmpty(journal.folders)
  await writeFile(file, JSON.stringify({ ...journal, undone: true }))
  return { back: left.length, gone: journal.moves.length - left.length }
}
