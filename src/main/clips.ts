import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'

export const clipSchema = z.object({ id: z.string(), text: z.string(), at: z.number(), pinned: z.boolean() })
export type Clip = z.infer<typeof clipSchema>
export interface Clips { on: boolean; paused: boolean; list: Clip[]; /** How many private things were passed over since it started. */ skipped: number }
export interface ClipDeps {
  file: string
  read(): Promise<{ text: string } | 'private' | null>
  /** Windows' own encryption, tied to this person's account. */
  lock(text: string): Buffer
  unlock(data: Buffer): string
  onChange(): void
}
const MOST = 300
const LONGEST = 200_000
const EVERY = 700

/** Remembers copied text, but only after being asked to, only on this PC, and never what is marked private. */
export class ClipHistory {
  private list: Clip[] = []
  private timer: NodeJS.Timeout | null = null
  private last: string | null = null
  private paused = false
  private skipped = 0
  private looking = false
  private wasPrivate = false
  private line: Promise<unknown> = Promise.resolve()
  constructor(private readonly deps: ClipDeps) {}

  async load(): Promise<void> {
    try { this.list = z.array(clipSchema).parse(JSON.parse(this.deps.unlock(await readFile(this.deps.file)))) } catch { this.list = [] }
  }
  view = (): Clips => ({ on: this.timer !== null, paused: this.paused, list: this.list, skipped: this.skipped })

  /** What is on the clipboard at the moment of switching on was copied before anyone agreed, so it is left out. */
  async start(): Promise<void> {
    if (this.timer) return
    this.timer = setInterval(() => void this.look(), EVERY)
    const now = await this.deps.read().catch(() => null)
    this.last = now && now !== 'private' ? now.text : null
    this.wasPrivate = now === 'private'
    this.deps.onChange()
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.paused = false
    this.deps.onChange()
  }
  async pause(on: boolean): Promise<void> {
    this.paused = on
    if (!on) { const now = await this.deps.read().catch(() => null); this.last = now && now !== 'private' ? now.text : this.last }
    this.deps.onChange()
  }
  async look(): Promise<void> {
    if (this.looking || this.paused || !this.timer) return
    this.looking = true
    try {
      const got = await this.deps.read()
      if (got === 'private') { if (!this.wasPrivate) { this.wasPrivate = true; this.skipped++; this.last = null; this.deps.onChange() } return }
      this.wasPrivate = false
      if (!got || got.text === this.last || this.paused || !this.timer) return
      this.last = got.text
      if (!got.text.trim() || got.text.length > LONGEST) return
      const old = this.list.find((c) => c.text === got.text)
      this.set([{ id: old?.id ?? randomUUID(), text: got.text, at: Date.now(), pinned: old?.pinned ?? false }, ...this.list.filter((c) => c !== old)])
    } catch { /* Another program is holding the clipboard. The next look will do. */ } finally { this.looking = false }
  }
  pin(id: string, on: boolean): void { this.set(this.list.map((c) => (c.id === id ? { ...c, pinned: on } : c))) }
  remove(id: string): void { this.set(this.list.filter((c) => c.id !== id)) }
  clear(all: boolean): void { this.set(all ? [] : this.list.filter((c) => c.pinned)) }
  /** Copied from here, so it is not news. */
  copied(id: string): string | null { const c = this.list.find((x) => x.id === id); if (!c) return null; this.last = c.text; return c.text }
  settled = (): Promise<unknown> => this.line

  private set(list: Clip[]): void {
    let loose = 0
    this.list = list.filter((c) => c.pinned || ++loose <= MOST)
    const body = this.list.length ? this.deps.lock(JSON.stringify(this.list)) : null
    this.line = this.line.then(async () => {
      // Nothing left means nothing on disk either.
      if (!body) return rm(this.deps.file, { force: true })
      await mkdir(dirname(this.deps.file), { recursive: true })
      const temp = `${this.deps.file}.tmp`
      await writeFile(temp, body)
      await rename(temp, this.deps.file)
    }).catch(() => {})
    this.deps.onChange()
  }
}
