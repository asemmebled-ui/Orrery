import { acceptsUrl, parseWebUrl, type ToolManifest } from './manifest'

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** How well one typed word matches one target word. 0 means not at all. */
function wordScore(q: string, target: string): number {
  if (target === q) return 1
  if (target.startsWith(q)) return 0.85
  if (q.length >= 3 && target.includes(q)) return 0.5
  if (q.length >= 4 && target.length >= 4 && withinOneEdit(q, target)) return 0.55
  return 0
}

/** One missing, extra, wrong or swapped letter. The end of the target may still be untyped. */
function withinOneEdit(q: string, target: string): boolean {
  if (q[0] !== target[0]) return false
  let i = 0
  while (i < q.length && q[i] === target[i]) i++
  const rest = q.slice(i)
  const t = target.slice(i)
  return (
    t.startsWith(rest.slice(1)) ||
    t.slice(1).startsWith(rest) ||
    t.slice(1).startsWith(rest.slice(1)) ||
    (rest.length > 1 && rest[0] === t[1] && rest[1] === t[0] && t.slice(2).startsWith(rest.slice(2)))
  )
}

export function scoreTool(tool: ToolManifest, query: string): number {
  const typed = words(query)
  if (!typed.length) return 0
  const phrase = typed.join(' ')
  const name = words(tool.name)
  const fields: [string[], number][] = [
    [name, 10],
    ...tool.keywords.map((k): [string[], number] => [words(k), 7]),
    [words(tool.category), 4],
    [words(tool.description), 3]
  ]
  let total = 0
  for (const q of typed) {
    let best = 0
    for (const [field, weight] of fields) for (const w of field) best = Math.max(best, wordScore(q, w) * weight)
    // Short joining words may miss; anything meaningful has to match somewhere.
    if (best === 0 && q.length > 2) return 0
    total += best
  }
  total /= typed.length
  if (name.join(' ').startsWith(phrase)) total += 6
  if (tool.keywords.some((k) => words(k).join(' ').startsWith(phrase))) total += 5
  return total
}

export interface SearchOptions {
  isBuilt?: (id: string) => boolean
  usage?: (id: string) => number
}

export function searchTools(tools: readonly ToolManifest[], query: string, options: SearchOptions = {}): ToolManifest[] {
  const url = parseWebUrl(query)
  const scored = tools.map((tool) => {
    if (url) {
      if (!acceptsUrl(tool, url)) return { tool, score: 0 }
      // A tool made for this exact site beats one that takes anything.
      return { tool, score: tool.accepts.urls === 'any' ? 5 : 20 }
    }
    return { tool, score: scoreTool(tool, query) }
  })
  return scored
    .filter((s) => s.score > 0)
    .map((s) => ({ ...s, score: s.score + (options.isBuilt?.(s.tool.id) === false ? -4 : 0) + Math.min(2, Math.log2(1 + (options.usage?.(s.tool.id) ?? 0)) * 0.4) }))
    .sort((a, b) => b.score - a.score || a.tool.number - b.tool.number)
    .map((s) => s.tool)
}
