const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const small = new Set('a an and as at but by for from if in nor of on or so the to up with yet'.split(' '))
const lines = (f: (l: string[]) => string[]) => (t: string): string => f(t.split('\n')).join('\n')
const words = (t: string): string[] => t.split(/[^\p{L}\p{N}]+/u).flatMap((w) => w.split(/(?<=\p{Ll})(?=\p{Lu})/u)).filter(Boolean)
const cap = (w: string): string => { const [first = '', ...rest] = w; return first.toLocaleUpperCase() + rest.join('') }

export const ACTIONS: { group: string; list: { id: string; name: string; about?: string; run: (t: string) => string }[] }[] = [
  { group: 'Capitals', list: [
    { id: 'upper', name: 'UPPER CASE', run: (t) => t.toLocaleUpperCase() }, { id: 'lower', name: 'lower case', run: (t) => t.toLocaleLowerCase() },
    { id: 'sentence', name: 'Sentence case', run: (t) => t.toLocaleLowerCase().replace(/(^|[.!?…]["'”’)]*\s+|\n\s*)(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase()).replace(/\bi\b(?=['’\s.,!?]|$)/g, 'I') },
    { id: 'title', name: 'Title Case', run: lines((l) => l.map((x) => { let n = 0; const total = (x.match(/[\p{L}\p{N}'’]+/gu) ?? []).length; return x.toLocaleLowerCase().replace(/[\p{L}\p{N}'’]+/gu, (w) => (++n === 1 || n === total || !small.has(w) ? cap(w) : w)) })) },
    { id: 'snake', name: 'snake_case', run: lines((l) => l.map((x) => words(x).join('_').toLowerCase())) }, { id: 'kebab', name: 'kebab-case', run: lines((l) => l.map((x) => words(x).join('-').toLowerCase())) },
    { id: 'camel', name: 'camelCase', run: lines((l) => l.map((x) => words(x).map((w, i) => (i ? cap(w.toLowerCase()) : w.toLowerCase())).join(''))) }
  ] },
  { group: 'Spaces', list: [
    { id: 'tidy', name: 'Tidy spaces', about: 'One space between words, none at the ends of lines', run: (t) => t.replace(/[^\S\n]+/g, ' ').replace(/^ | $/gm, '') },
    { id: 'blank', name: 'Remove empty lines', run: lines((l) => l.filter((x) => x.trim())) }, { id: 'join', name: 'Join lines', about: 'Paragraphs stay apart', run: (t) => t.split(/\n\s*\n/).map((p) => p.replace(/-\n(?=\p{Ll})/gu, '').replace(/\s*\n\s*/g, ' ').trim()).join('\n\n') },
    { id: 'invisible', name: 'Remove hidden characters', about: 'Zero-width marks and odd spaces that come with copied text', run: (t) => t.replace(/[\u200b\u200e\u200f\u2060\ufeff\u00ad\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ') },
    { id: 'quotes', name: 'Straight quotes', about: 'Turns “curly” quotes and long dashes into plain ones', run: (t) => t.replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...') }
  ] },
  { group: 'Lines', list: [
    { id: 'az', name: 'Sort A to Z', run: lines((l) => [...l].sort(collate.compare)) }, { id: 'za', name: 'Sort Z to A', run: lines((l) => [...l].sort((a, b) => collate.compare(b, a))) },
    { id: 'length', name: 'Sort by length', run: lines((l) => [...l].sort((a, b) => a.length - b.length)) }, { id: 'reverse', name: 'Turn upside down', run: lines((l) => [...l].reverse()) },
    { id: 'dedupe', name: 'Remove repeats', about: 'Keeps the first of each line', run: lines((l) => [...new Set(l)]) }, { id: 'number', name: 'Number the lines', run: lines((l) => l.map((x, i) => `${i + 1}. ${x}`)) }
  ] }
]
export const act = (id: string, t: string): string => ACTIONS.flatMap((g) => g.list).find((a) => a.id === id)!.run(t.replace(/\r\n?/g, '\n'))

export interface Counts { words: number; letters: number; noSpaces: number; lines: number; sentences: number; paragraphs: number; minutes: number }
export function count(t: string): Counts {
  let [n, letters, noSpaces] = [0, 0, 0]
  // The language's own rules, so Japanese and Thai are counted too, and an emoji is one letter.
  for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(t)) if (s.isWordLike) n++
  for (const s of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)) { letters++; if (s.segment.trim()) noSpaces++ }
  const sentences = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(t)].filter((s) => /[\p{L}\p{N}]/u.test(s.segment)).length
  return { words: n, letters, noSpaces, lines: t ? t.split(/\r\n?|\n/).length : 0, sentences, paragraphs: t.split(/\n\s*\n/).filter((p) => p.trim()).length, minutes: n / 230 }
}
