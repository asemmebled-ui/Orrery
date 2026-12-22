/** Reads page lists such as "1-3, 5, 8-". "8-" runs to the end and "5-3" runs backwards. */
export function parsePages(text: string, count: number): { ranges: [number, number][]; problem: null } | { ranges: null; problem: string } {
  const ranges: [number, number][] = []
  for (const part of text.replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)?(-)?(\d+)?$/.exec(part)
    if (!m || (!m[1] && !m[3])) return { ranges: null, problem: `"${part}" is not a page or a range.` }
    const from = m[1] ? Number(m[1]) : 1
    const to = m[3] ? Number(m[3]) : m[2] ? count : from
    for (const n of [from, to]) if (n < 1 || n > count) return { ranges: null, problem: `There is no page ${n}. This PDF has ${count}.` }
    ranges.push([from, to])
  }
  return ranges.length ? { ranges, problem: null } : { ranges: null, problem: 'Choose at least one page.' }
}

export const rangeText = ([a, b]: [number, number]): string => (a === b ? String(a) : `${a}-${b}`)
export const expand = (ranges: [number, number][]): number[] =>
  ranges.flatMap(([a, b]) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a <= b ? a + i : a - i)))

/** The shortest way to write a set of pages, for example "1-3, 5". */
export function writePages(pages: number[]): string {
  const out: [number, number][] = []
  for (const p of [...new Set(pages)].sort((a, b) => a - b)) {
    const last = out.at(-1)
    if (last && last[1] === p - 1) last[1] = p
    else out.push([p, p])
  }
  return out.map(rangeText).join(', ')
}
