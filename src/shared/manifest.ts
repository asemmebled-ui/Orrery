import type { CategoryId } from './categories'

/** Which concurrency limit a tool's jobs count against. */
export type Lane = 'cpu' | 'net' | 'light' | 'ai'

export interface ToolManifest {
  /** Must equal the folder name. */
  id: string
  /** Catalogue number. Also sets the order inside a constellation. */
  number: number
  name: string
  category: CategoryId
  description: string
  /** Words and phrases someone might type when looking for this. */
  keywords: string[]
  accepts: {
    /** Lower case, no dot. Empty when the tool takes no files. */
    extensions: string[]
    /** 'any' for every web link, or a list of host names. */
    urls?: 'any' | string[]
    /** Whole folders can be dropped on this tool. */
    folders?: boolean
  }
  /** Defaults to 'cpu'. */
  lane?: Lane
  /**
   * False keeps its jobs out of the saved history: tools that see passwords or private text, and jobs that
   * make no sense a second time, such as a rename.
   */
  history?: false
  /** Files already open stay open when new ones arrive. */
  keepsFiles?: boolean
  /** Stroke-only SVG path data on a 24 x 24 grid. */
  icon: string
}

export const defineManifest = (m: ToolManifest): ToolManifest => m

export function acceptsFile(m: ToolManifest, name: string): boolean {
  const dot = name.lastIndexOf('.')
  return acceptsExtension(m, dot > 0 ? name.slice(dot + 1) : '')
}

/** The same question for something already described, which may be a folder. */
export const takes = (m: ToolManifest, f: { name: string; kind: string }): boolean => (f.kind === 'folder' ? m.accepts.folders === true : acceptsFile(m, f.name))

export function acceptsExtension(m: ToolManifest, ext: string): boolean {
  return m.accepts.extensions.includes('*') || m.accepts.extensions.includes(ext.toLowerCase())
}

export function acceptsUrl(m: ToolManifest, url: URL): boolean {
  const { urls } = m.accepts
  if (!urls) return false
  if (urls === 'any') return true
  return urls.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))
}

/** Reads a string as a web link, or returns null. */
export function parseWebUrl(text: string): URL | null {
  const t = text.trim()
  if (!/^https?:\/\/\S+$/i.test(t)) return null
  try {
    return new URL(t)
  } catch {
    return null
  }
}
