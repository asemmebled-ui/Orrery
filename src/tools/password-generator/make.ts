import { z } from 'zod'

const letters = z.object({ kind: z.literal('letters'), length: z.number().int().min(8).max(64), upper: z.boolean(), digits: z.boolean(), signs: z.boolean(), clear: z.boolean() })
const phrase = z.object({ kind: z.literal('words'), count: z.number().int().min(3).max(12), between: z.string().max(3), capital: z.boolean(), digit: z.boolean() })
export const choiceSchema = z.discriminatedUnion('kind', [letters, phrase])
export type Letters = z.infer<typeof letters>
export type Phrase = z.infer<typeof phrase>
export type Choice = z.infer<typeof choiceSchema>

/** A whole number below `n`, every one equally likely. Values that would favour the low ones are thrown away and drawn again. */
export function pick(n: number): number {
  if (n < 1 || n > 2 ** 32) throw new RangeError('Out of range')
  const limit = 2 ** 32 - (2 ** 32 % n)
  const box = new Uint32Array(1)
  do crypto.getRandomValues(box); while (box[0]! >= limit)
  return box[0]! % n
}
const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', signs: '!@#$%^&*()-_=+[]{};:,.?/' }
/** Easily mistaken for one another when read out or written down. */
const ALIKE = /[Il1|O0o]/g
export const setsOf = (c: Letters): string[] => [SETS.lower, ...(c.upper ? [SETS.upper] : []), ...(c.digits ? [SETS.digits] : []), ...(c.signs ? [SETS.signs] : [])].map((s) => (c.clear ? s.replace(ALIKE, '') : s))

export function make(c: Choice, words: readonly string[]): string {
  if (c.kind === 'words') {
    const list = Array.from({ length: c.count }, () => words[pick(words.length)]!).map((w) => (c.capital ? w[0]!.toUpperCase() + w.slice(1) : w))
    if (c.digit) { const i = pick(list.length); list[i] += String(pick(10)) }
    return list.join(c.between)
  }
  const sets = setsOf(c)
  const all = sets.join('')
  // Drawn again until every kind is there. This keeps all allowed passwords equally likely, unlike placing one of each by hand.
  for (;;) {
    const p = Array.from({ length: c.length }, () => all[pick(all.length)]!).join('')
    if (sets.every((s) => [...p].some((ch) => s.includes(ch)))) return p
  }
}
/** Exact, because the way it was made is known. */
export const bitsOf = (c: Choice, words: number): number => (c.kind === 'words' ? c.count * Math.log2(words) + (c.digit ? Math.log2(10 * c.count) : 0) : c.length * Math.log2(setsOf(c).join('').length))
/** How long a well-equipped thief would need, at a hundred billion guesses a second. */
export function timeToGuess(bits: number): string {
  const s = 2 ** (bits - 1) / 1e11
  if (s < 1) return 'less than a second'
  const steps: [string, number][] = [['second', 1], ['minute', 60], ['hour', 3600], ['day', 86400], ['year', 31_557_600]]
  const [unit, size] = steps.findLast(([, n]) => s >= n)!
  const n = s / size
  if (unit !== 'year' || n < 1000) return `about ${Math.round(n)} ${unit}${Math.round(n) === 1 ? '' : 's'}`
  if (n > 1.4e10) return 'longer than the universe has existed'
  return `about ${n >= 1e9 ? `${Math.round(n / 1e9)} billion` : n >= 1e6 ? `${Math.round(n / 1e6)} million` : `${Math.round(n / 1000)} thousand`} years`
}
