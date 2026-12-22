import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface Note { id: string; text: string; at: number }
const NAME = /^([0-9a-f-]{36})\.md$/

/** Notes are plain Markdown files, one each, so they can be read and backed up without Orrery. */
export class Notes {
  private line: Promise<unknown> = Promise.resolve()
  constructor(readonly dir: string) {}

  async list(): Promise<Note[]> {
    await this.line
    const names = await readdir(this.dir).catch(() => [] as string[])
    const all = await Promise.all(names.map(async (n): Promise<Note | null> => {
      const id = NAME.exec(n)?.[1]
      if (!id) return null
      const p = join(this.dir, n)
      try { return { id, text: await readFile(p, 'utf8'), at: (await stat(p)).mtimeMs } } catch { return null }
    }))
    return all.filter((x) => x !== null).sort((a, b) => b.at - a.at)
  }
  /** One write at a time, and each lands whole: a crash leaves the old text or the new, never half of it. */
  save(id: string, text: string): Promise<void> {
    const next = this.line.then(async () => {
      await mkdir(this.dir, { recursive: true })
      const temp = join(this.dir, `.${randomUUID()}.tmp`)
      try { await writeFile(temp, text); await rename(temp, this.path(id)) } catch (e) { await rm(temp, { force: true }); throw e }
    })
    this.line = next.catch(() => {})
    return next
  }
  path = (id: string): string => join(this.dir, `${id}.md`)
  settled = (): Promise<unknown> => this.line
}
