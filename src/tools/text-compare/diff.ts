import { createTwoFilesPatch, diffLines, diffWordsWithSpace } from 'diff'

export interface Piece { text: string; changed: boolean }
export interface Row { kind: 'same' | 'changed' | 'removed' | 'added'; left: number | null; right: number | null; a: Piece[]; b: Piece[] }
export interface Choices { spaces: boolean; capitals: boolean }
const LIMIT = 4000
const whole = (text: string): Piece[] => [{ text, changed: false }]
/** A last line break ends the last line. It does not begin another. */
const linesOf = (t: string): string[] => (t === '' ? [] : t.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n'))

/** Lines side by side, with the words that differ marked. Null when it would take too long. */
export function compare(a: string, b: string, c: Choices): Row[] | null {
  const [left, right] = [linesOf(a), linesOf(b)]
  const key = (lines: string[]): string => lines.map((l) => { let k = c.spaces ? l.replace(/\s+/g, ' ').trim() : l; if (c.capitals) k = k.toLowerCase(); return `${k}\n` }).join('')
  const parts = diffLines(key(left), key(right), { timeout: LIMIT })
  if (!parts) return null
  // Compared by their simplified form, but shown as they really are.
  const rows: Row[] = []
  let [i, j] = [0, 0]
  for (let n = 0; n < parts.length; n++) {
    const p = parts[n]!
    const count = p.count
    if (!p.added && !p.removed) { for (let k = 0; k < count; k++, i++, j++) rows.push({ kind: 'same', left: i + 1, right: j + 1, a: whole(left[i] ?? ''), b: whole(right[j] ?? '') }); continue }
    const next = parts[n + 1]
    const pair = p.removed && next?.added ? next.count : p.added && next?.removed ? next.count : 0
    const [gone, came] = p.removed ? [count, pair] : [pair, count]
    if (pair) n++
    for (let k = 0; k < Math.max(gone, came); k++) {
      const [l, r] = [k < gone ? left[i + k]! : null, k < came ? right[j + k]! : null]
      if (l !== null && r !== null) {
        const words = l.length + r.length < 6000 ? diffWordsWithSpace(l, r, { ignoreCase: c.capitals }) : [{ value: l, removed: true, added: false }, { value: r, added: true, removed: false }]
        rows.push({ kind: 'changed', left: i + k + 1, right: j + k + 1, a: words.filter((w) => !w.added).map((w) => ({ text: w.value, changed: w.removed })), b: words.filter((w) => !w.removed).map((w) => ({ text: w.value, changed: w.added })) })
      } else if (l !== null) rows.push({ kind: 'removed', left: i + k + 1, right: null, a: whole(l), b: [] })
      else rows.push({ kind: 'added', left: null, right: j + k + 1, a: [], b: whole(r!) })
    }
    i += gone
    j += came
  }
  return rows
}
export const patch = (a: string, b: string, names: [string, string]): string => createTwoFilesPatch(names[0], names[1], a, b)
/** Hides long unchanged stretches, keeping a few lines around each change. */
export function folded(rows: Row[], around = 3): (Row | { gap: number; at: number })[] {
  const keep = new Uint8Array(rows.length)
  rows.forEach((r, i) => { if (r.kind !== 'same') keep.fill(1, Math.max(0, i - around), i + around + 1) })
  const out: (Row | { gap: number; at: number })[] = []
  for (let i = 0; i < rows.length;) {
    if (keep[i]) { out.push(rows[i++]!); continue }
    let j = i
    while (j < rows.length && !keep[j]) j++
    if (j - i < 4) out.push(...rows.slice(i, j))
    else out.push({ gap: j - i, at: i })
    i = j
  }
  return out
}
