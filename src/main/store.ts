import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { settingsSchema, stateSchema, type AppState, type Settings } from '../shared/state'

/** Settings, favourites, usage and presets in one JSON file, written atomically. */
export class Store {
  private data: AppState
  /** Set when a damaged file was moved aside at start. */
  readonly recoveredFrom: string | null = null

  constructor(private readonly file: string, private readonly onChange: (s: AppState) => void = () => {}) {
    let data = stateSchema.parse({})
    if (existsSync(file)) {
      try {
        data = stateSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
      } catch {
        this.recoveredFrom = `${file}.damaged-${Date.now()}`
        copyFileSync(file, this.recoveredFrom)
      }
    }
    this.data = data
  }

  get = (): AppState => this.data

  patchSettings(patch: Partial<Settings>): void {
    this.commit({ ...this.data, settings: settingsSchema.parse({ ...this.data.settings, ...patch }) })
  }

  touch(toolId: string): void {
    const count = (this.data.usage[toolId]?.count ?? 0) + 1
    this.commit({ ...this.data, usage: { ...this.data.usage, [toolId]: { count, last: Date.now() } } })
  }

  toggleFavourite(toolId: string): void {
    const has = this.data.favourites.includes(toolId)
    this.commit({ ...this.data, favourites: has ? this.data.favourites.filter((f) => f !== toolId) : [...this.data.favourites, toolId] })
  }

  savePreset(toolId: string, name: string, options: Record<string, unknown>): void {
    const current = this.data.presets[toolId] ?? []
    const existing = current.find((p) => p.name === name)
    const next = existing ? current.map((p) => (p === existing ? { ...p, options } : p)) : [...current, { id: randomUUID(), name, options }]
    this.commit({ ...this.data, presets: { ...this.data.presets, [toolId]: next } })
  }

  deletePreset(toolId: string, id: string): void {
    this.commit({ ...this.data, presets: { ...this.data.presets, [toolId]: (this.data.presets[toolId] ?? []).filter((p) => p.id !== id) } })
  }

  markTrayNotice(): void {
    this.commit({ ...this.data, trayNoticeShown: true })
  }

  /** Replaces everything. Throws when the text is not a valid export. */
  import(text: string): void {
    this.commit(stateSchema.parse(JSON.parse(text)))
  }

  private commit(next: AppState): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    writeFileSync(temp, JSON.stringify(next, null, 2))
    renameSync(temp, this.file)
    this.data = next
    this.onChange(next)
  }
}
