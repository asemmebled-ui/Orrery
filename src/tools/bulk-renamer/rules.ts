import { z } from 'zod'

export const rulesSchema = z.object({
  find: z.string().max(300), replace: z.string().max(300), pattern: z.boolean(), matchCase: z.boolean(),
  /** What the new name is built from. {name} is the old one after find and replace. */
  template: z.string().max(300),
  capitals: z.enum(['keep', 'lower', 'upper', 'title']),
  start: z.number().int().min(0).max(999999), step: z.number().int().min(1).max(1000), digits: z.number().int().min(1).max(8),
  sort: z.enum(['list', 'name', 'date']),
  lowerExt: z.boolean()
})
export type Rules = z.infer<typeof rulesSchema>
export const PLAIN: Rules = { find: '', replace: '', pattern: false, matchCase: false, template: '{name}', capitals: 'keep', start: 1, step: 1, digits: 2, sort: 'list', lowerExt: false }
export interface Item { path: string; name: string; /** Milliseconds, when it was last changed. */ at: number; /** When a photo was taken, if it says. */ taken: number | null }
export interface Renamed { path: string; from: string; to: string; problem: string | null }
export const PARTS = [['{name}', 'The old name'], ['{n}', 'A number'], ['{date}', 'Date taken or changed'], ['{time}', 'Its time'], ['{folder}', 'Its folder']] as const

const two = (n: number): string => String(n).padStart(2, '0')
const escape = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The searching rule, or a reason it cannot be used. */
export function finder(r: Rules): RegExp | string | null {
  if (!r.find) return null
  try { return new RegExp(r.pattern ? r.find : escape(r.find), `gu${r.matchCase ? '' : 'i'}`) } catch (e) { return e instanceof Error ? e.message.replace(/^Invalid regular expression: /, '') : 'This pattern is not valid.' }
}

/** Why Windows would refuse a name. */
export function nameProblem(name: string): string | null {
  if (!name.replace(/\.[^.]*$/, '').trim() && !/^\.[^.]/.test(name)) return 'The name is empty'
  const bad = /[<>:"/\\|?*]/.exec(name)
  if (bad) return `Windows does not allow ${bad[0]}`
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) return 'It holds a hidden character'
  if (/[. ]$/.test(name)) return 'It cannot end with a dot or space'
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(name)) return 'Windows keeps this name for itself'
  if (name.length > 240) return 'It is too long'
  return null
}
const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Works out every new name, in the order the numbers follow, and marks the ones that cannot be used. */
export function rename(items: Item[], r: Rules): Renamed[] {
  const find = finder(r)
  const when = (i: Item): number => i.taken ?? i.at
  const list = r.sort === 'list' ? items : [...items].sort((a, b) => (r.sort === 'name' ? collate.compare(a.name, b.name) : when(a) - when(b) || collate.compare(a.name, b.name)))
  const out = list.map((item, i): Renamed => {
    const dot = item.name.lastIndexOf('.')
    const [stem, ext] = dot > 0 ? [item.name.slice(0, dot), item.name.slice(dot)] : [item.name, '']
    const old = find instanceof RegExp ? (r.pattern ? stem.replace(find, r.replace) : stem.replace(find, () => r.replace)) : stem
    const d = new Date(when(item))
    const n = String(r.start + i * r.step).padStart(r.digits, '0')
    const folder = item.path.split(/[\\/]/).at(-2) ?? ''
    let made = r.template.replace(/\{(name|n|date|time|folder)\}/g, (_, k: string) => ({ name: old, n, date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`, folder: folder.replace(/:$/, '') })[k]!)
    if (r.capitals === 'lower') made = made.toLowerCase()
    else if (r.capitals === 'upper') made = made.toUpperCase()
    else if (r.capitals === 'title') made = made.toLowerCase().replace(/(^|[\s_\-.([])(\p{L})/gu, (_, before: string, l: string) => before + l.toUpperCase())
    const to = made.trim() + (r.lowerExt ? ext.toLowerCase() : ext)
    return { path: item.path, from: item.name, to, problem: nameProblem(to) }
  })
  const place = (x: Renamed): string => `${x.path.slice(0, x.path.length - x.from.length)}${x.to}`.toLowerCase()
  const seen = new Map<string, number>()
  for (const x of out) seen.set(place(x), (seen.get(place(x)) ?? 0) + 1)
  return out.map((x) => (!x.problem && seen.get(place(x))! > 1 ? { ...x, problem: 'Another file would get the same name' } : x))
}
