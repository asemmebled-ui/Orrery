/** Passwords people really choose first. Anything built around one is weak, however long. */
const COMMON = /pass(word)?|qwert|asdf|letmein|welcome|admin|iloveyou|dragon|monkey|football|abc123|111|123|000|summer|winter|secret|master|login|sunshine|princess/gi
export interface Strength { level: 0 | 1 | 2 | 3 | 4; word: string; bits: number }

/** A careful estimate for passwords a person typed. It says what is weak, and never promises that something is strong enough for ever. */
export function strengthOf(p: string): Strength {
  const chars = [...p.replace(COMMON, 'x')]
  let kinds = 0
  if (/[a-z]/.test(p)) kinds += 26
  if (/[A-Z]/.test(p)) kinds += 26
  if (/\d/.test(p)) kinds += 10
  if (/[^a-zA-Z0-9\s]/.test(p)) kinds += 24
  if (/\s/.test(p)) kinds += 1
  // Repeats and runs such as "aaaa" or "4567" add almost nothing.
  const fresh = chars.filter((c, i) => i === 0 || (c !== chars[i - 1] && Math.abs(c.codePointAt(0)! - chars[i - 1]!.codePointAt(0)!) !== 1)).length
  const letters = fresh * Math.log2(Math.max(2, kinds))
  // Several words are guessed word by word, not letter by letter.
  const words = p.trim().split(/[\s\-_.]+/).filter((w) => /^\p{L}{3,}$/u.test(w))
  let bits = words.length >= 2 && words.join('').length > p.length * 0.6 ? Math.min(letters, new Set(words.map((w) => w.toLowerCase())).size * 12.9 + (p.length - words.join('').length) * 1.5) : letters * (words.length === 1 && words[0] === p ? 0.6 : 0.85)
  // A word with some letters swapped for lookalikes is still a word, and guessing programs try those swaps first.
  const undone = p.toLowerCase().replace(/[04315$@7!]/g, (c) => ({ 0: 'o', 4: 'a', 3: 'e', 1: 'i', 5: 's', $: 's', '@': 'a', 7: 't', '!': 'i' })[c]!)
  const word = words.length < 2 ? /[a-z]{6,}/.exec(undone)?.[0] : undefined
  const vowels = (word?.match(/[aeiouy]/g) ?? []).length / (word?.length ?? 1)
  if (word && vowels > 0.27 && vowels < 0.65) bits = Math.min(bits, 20 + (p.length - word.length) * 5)
  const level = bits < 28 ? 0 : bits < 42 ? 1 : bits < 58 ? 2 : bits < 76 ? 3 : 4
  return { level, bits: Math.round(bits), word: ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'][level]! }
}
