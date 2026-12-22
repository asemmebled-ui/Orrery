export interface Part { raw: string; says: string; inside?: Part[] }
const NAMED: Record<string, string> = { d: 'a digit', D: 'anything but a digit', w: 'a letter, digit or underscore', W: 'anything but a letter, digit or underscore', s: 'a space, tab or line break', S: 'anything but a space', n: 'a line break', t: 'a tab', r: 'a carriage return', v: 'a vertical tab', f: 'a form feed', '0': 'a null character' }
const PROPS: Record<string, string> = { L: 'a letter in any language', Lu: 'a capital letter in any language', Ll: 'a small letter in any language', N: 'a number sign of any kind', P: 'a punctuation mark', S: 'a symbol', Z: 'a kind of space', Emoji: 'an emoji character' }
const quote = (t: string): string => (t === ' ' ? 'a space' : t === '"' ? "'\"'" : `"${t}"`)
const list = (a: string[]): string => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} or ${a.at(-1)}`)
const times = (q: string): string => {
  const lazy = q.length > 1 && q.endsWith('?')
  const b = lazy ? q.slice(0, -1) : q
  const m = /^\{(\d+)(?:(,)(\d*))?\}$/.exec(b)
  const n = b === '*' ? 'any number of times, or not at all' : b === '+' ? 'once or more' : b === '?' ? 'once or not at all' : !m ? b : !m[2] ? `exactly ${m[1]} times` : !m[3] ? `${m[1]} times or more` : `${m[1]} to ${m[3]} times`
  return n + (lazy ? ', as few as possible' : '')
}

/** Describes a pattern piece by piece. The pattern has to be valid, which the browser checks first. */
export function explain(source: string, flags: string): Part[] {
  let i = 0
  let group = 0
  const set = flags.includes('v')
  const escape = (inSet: boolean): string => {
    const c = source[++i] ?? ''
    i++
    if (inSet && c === 'b') return 'a backspace'
    if (NAMED[c] && !(c === '0' && /\d/.test(source[i] ?? ''))) return NAMED[c]
    if (c === 'b') return 'the edge of a word'
    if (c === 'B') return 'not the edge of a word'
    if (c === 'x') { const h = source.slice(i, i + 2); i += 2; return `the character ${quote(String.fromCharCode(parseInt(h, 16)))}` }
    if (c === 'u') { const m = /^(?:\{([0-9a-f]+)\}|([0-9a-f]{4}))/i.exec(source.slice(i)); if (m) { i += m[0].length; return `the character ${quote(String.fromCodePoint(parseInt((m[1] ?? m[2])!, 16)))}` } }
    if (c === 'c') { const l = source[i++] ?? ''; return `the control character Ctrl+${l.toUpperCase()}` }
    if ((c === 'p' || c === 'P') && source[i] === '{') { const end = source.indexOf('}', i); const name = source.slice(i + 1, end); i = end + 1; const what = PROPS[name] ?? `a character of the kind ${name.replace(/^(Script|sc|Script_Extensions|scx)=/, '')}`; return c === 'P' ? `anything but ${what}` : what }
    if (c === 'k') { const end = source.indexOf('>', i); const name = source.slice(i + 1, end); i = end + 1; return `the same text that "${name}" found` }
    if (/[1-9]/.test(c)) { let n = c; while (/\d/.test(source[i] ?? '')) n += source[i++]; return `the same text that group ${n} found` }
    return quote(c)
  }
  const klass = (): string => {
    i++
    const not = source[i] === '^'
    if (not) i++
    const got: string[] = []
    while (i < source.length && source[i] !== ']') {
      if (set && source[i] === '[') { got.push(klass()); continue }
      const one = source[i] === '\\' ? escape(true) : quote(source[i++]!)
      if (source[i] === '-' && source[i + 1] !== ']' && !(set && source[i + 1] === '-')) { i++; const to = source[i] === '\\' ? escape(true) : quote(source[i++]!); got.push(`${one.replace(/"/g, '')} to ${to.replace(/"/g, '')}`) } else got.push(one)
    }
    i++
    return !got.length ? (not ? 'any character at all' : 'nothing, so this never matches') : `${not ? 'any character except ' : got.length > 1 ? 'one of ' : ''}${list(got)}`
  }
  const sequence = (): Part[] => {
    const ways: Part[][] = [[]]
    const starts = [i]
    const add = (p: Part): void => { ways.at(-1)!.push(p) }
    while (i < source.length && source[i] !== ')') {
      const from = i
      const c = source[i]!
      let part: Part
      if (c === '|') { i++; ways.push([]); starts.push(i); continue }
      if (c === '^') { i++; part = { raw: c, says: flags.includes('m') ? 'the start of a line' : 'the start of the text' } }
      else if (c === '$') { i++; part = { raw: c, says: flags.includes('m') ? 'the end of a line' : 'the end of the text' } }
      else if (c === '.') { i++; part = { raw: c, says: flags.includes('s') ? 'any character' : 'any character except a line break' } }
      else if (c === '[') { const says = klass(); part = { raw: source.slice(from, i), says } }
      else if (c === '\\') { const says = escape(false); part = { raw: source.slice(from, i), says } }
      else if (c === '(') {
        const m = /^\((?:\?(?:<([^=!][^>]*)>|(:|=|!|<=|<!)|([a-z]*(?:-[a-z]*)?):))?/.exec(source.slice(i))!
        i += m[0].length
        const own = m[2] || m[3] !== undefined ? 0 : ++group
        const inside = sequence()
        i++
        part = { raw: source.slice(from, i), inside, says: m[1] ? `group ${own}, called "${m[1]}", remembers` : m[2] === '=' ? 'only if this comes next' : m[2] === '!' ? 'only if this does not come next' : m[2] === '<=' ? 'only if this comes just before' : m[2] === '<!' ? 'only if this does not come just before' : own ? `group ${own} remembers` : 'together' }
      } else {
        // Plain letters read better as one word, except the last when something repeats it.
        let text = ''
        while (i < source.length && !/[\\^$.|?*+()[\]{}]/.test(source[i]!)) { const ch = String.fromCodePoint(source.codePointAt(i)!); if (text && /^(?:[*+?]|\{\d+(?:,\d*)?\})/.test(source.slice(i + ch.length))) break; text += ch; i += ch.length }
        if (!text) text = source[i++]!
        part = { raw: text, says: quote(text) }
      }
      const q = /^(?:[*+?]|\{\d+(?:,\d*)?\})\??/.exec(source.slice(i))
      if (q) { i += q[0].length; part = { ...part, raw: source.slice(from, i), says: part.inside ? `${part.says}, ${times(q[0])}` : `${part.says}, ${times(q[0])}` } }
      add(part)
    }
    if (ways.length === 1) return ways[0]!
    return ways.map((w, n) => ({ raw: source.slice(starts[n], n + 1 < ways.length ? starts[n + 1]! - 1 : i), says: n ? 'or' : 'either', inside: w.length ? w : [{ raw: '', says: 'nothing at all' }] }))
  }
  return sequence()
}
