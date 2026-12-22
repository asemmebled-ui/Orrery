import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser'
import Papa from 'papaparse'
import { parseDocument, stringify } from 'yaml'

export type Format = 'json' | 'yaml' | 'csv' | 'xml'
export interface Choices { indent: 2 | 4 | 'tab'; sort: boolean; small: boolean }
/** What is wrong, in plain words, and where. */
export class DataError extends Error { constructor(message: string, readonly line: number | null = null, readonly column: number | null = null) { super(message) } }
export type Value = null | boolean | number | bigint | string | Value[] | { [k: string]: Value }

const at = (text: string, index: number): [number, number] => { const before = text.slice(0, index).split('\n'); return [before.length, before.at(-1)!.length + 1] }
const isObject = (v: Value | undefined): v is { [k: string]: Value } => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Plain numbers when they are exact, otherwise a form that loses no digit. */
const exact = (n: bigint): number | bigint => (n >= BigInt(Number.MIN_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n)

export function guess(text: string): Format {
  const t = text.trim()
  if (/^<[?!a-z_]/i.test(t)) return 'xml'
  if (/^[[{"]/.test(t) || /^(-?\d|true$|false$|null$)/.test(t) && !/[\n:,]/.test(t)) { try { JSON.parse(t); return 'json' } catch { if (/^[[{]/.test(t)) return 'json' } }
  const lines = t.split('\n').slice(0, 5)
  const count = (l: string): number => (l.match(/[,;\t]/g) ?? []).length
  if (lines.length > 1 && count(lines[0]!) > 0 && lines.every((l) => count(l) === count(lines[0]!)) && !/^[\w"' -]+:\s/m.test(t)) return 'csv'
  return 'yaml'
}

function readJson(text: string): Value {
  try {
    return JSON.parse(text, function (_k: string, v: unknown, ctx?: { source?: string }) { return typeof v === 'number' && ctx?.source && /^-?\d+$/.test(ctx.source) ? exact(BigInt(ctx.source)) : v } as never) as Value
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    const pos = /position (\d+)/.exec(m)
    const [line, col] = pos ? at(text, Number(pos[1])) : at(text, text.trimEnd().length)
    const near = pos ? text[Number(pos[1])] : undefined
    const before = pos ? text.slice(0, Number(pos[1])).trimEnd().at(-1) : undefined
    const why = !text.trim() ? 'There is nothing here yet' : near === undefined ? 'It ends too early. A bracket or quote is probably missing' : near === "'" ? 'JSON needs double quotes, not single ones' : (near === '}' || near === ']') && before === ',' ? 'There is a comma after the last item'
      : /property name/i.test(m) ? 'A name in double quotes was expected here' : near === '/' ? 'JSON cannot hold comments' : /control character/i.test(m) ? 'A line break or tab inside a text has to be written as \\n or \\t' : /after (array element|property value)/i.test(m) ? 'A comma or a closing bracket is missing before this' : `"${near === '\n' ? 'line break' : near}" was not expected here`
    throw new DataError(why, line, col)
  }
}
export function read(text: string, from: Format): Value {
  if (!text.trim()) throw new DataError('There is nothing here yet')
  if (from === 'json') return readJson(text)
  if (from === 'yaml') {
    const doc = parseDocument(text, { intAsBigInt: true, prettyErrors: true })
    const e = doc.errors[0]
    if (e) throw new DataError(e.message.split(/ at line \d/)[0]!.split('\n')[0]!, e.linePos?.[0].line ?? null, e.linePos?.[0].col ?? null)
    // A few lines of linked names can grow into billions of copies.
    let v: unknown
    try { v = doc.toJS({ maxAliasCount: 100 }) } catch { throw new DataError('This YAML repeats itself so often that it would fill the memory') }
    const plain = (x: unknown): Value => typeof x === 'bigint' ? exact(x) : Array.isArray(x) ? x.map(plain) : x instanceof Date ? x.toISOString() : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, plain(y)])) : (x as Value)
    return plain(v)
  }
  if (from === 'csv') {
    const r = Papa.parse<string[]>(text.trim(), { skipEmptyLines: 'greedy' })
    const bad = r.errors.find((e) => e.code !== 'UndetectableDelimiter')
    if (bad) throw new DataError(/quote/i.test(bad.code) ? 'A quote is opened and never closed' : bad.message, (bad.row ?? 0) + 1)
    const [head, ...rows] = r.data
    if (!head) throw new DataError('There is nothing here yet')
    const names = head.map((h, i) => h.trim() || `column ${i + 1}`).map((h, i, all) => (all.indexOf(h) === i ? h : `${h} ${all.slice(0, i + 1).filter((x) => x === h).length}`))
    rows.forEach((row, i) => { if (row.length > names.length) throw new DataError(`This row has ${row.length} cells, but the first row names ${names.length}`, i + 2) })
    // Only what reads back exactly the same becomes a number, so 007 and phone numbers stay as they are.
    const cell = (c: string): Value => (c !== '' && c.length < 16 && String(Number(c)) === c ? Number(c) : c === 'true' ? true : c === 'false' ? false : c)
    return rows.map((row) => Object.fromEntries(names.map((n, i) => [n, cell(row[i] ?? '')])))
  }
  const ok = XMLValidator.validate(text, { allowBooleanAttributes: true })
  if (ok !== true) throw new DataError(ok.err.msg.replace(/\.$/, ''), ok.err.line, ok.err.col)
  return new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', parseTagValue: false, parseAttributeValue: false, trimValues: true }).parse(text) as Value
}

const sorted = (v: Value): Value => (Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort((a, b) => a.localeCompare(b)).map((k) => [k, sorted(v[k]!)])) : v)

function json(v: Value, step: string, level = ''): string {
  if (typeof v === 'bigint') return String(v)
  if (Array.isArray(v)) { if (!v.length) return '[]'; const inner = level + step; return step ? `[\n${v.map((x) => inner + json(x, step, inner)).join(',\n')}\n${level}]` : `[${v.map((x) => json(x, step)).join(',')}]` }
  if (isObject(v)) { const k = Object.keys(v); if (!k.length) return '{}'; const inner = level + step; return step ? `{\n${k.map((x) => `${inner}${JSON.stringify(x)}: ${json(v[x]!, step, inner)}`).join(',\n')}\n${level}}` : `{${k.map((x) => `${JSON.stringify(x)}:${json(v[x]!, step)}`).join(',')}}` }
  return JSON.stringify(v)
}
/** Lays JSON out again without reading its values, so numbers, order and repeated names stay exactly as written. */
export function relayout(text: string, step: string): string {
  let out = ''
  let level = 0
  const line = (): string => (step ? `\n${step.repeat(level)}` : '')
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? []
  tokens.forEach((t, i) => {
    if (t === '{' || t === '[') { const empty = tokens[i + 1] === (t === '{' ? '}' : ']'); out += t; level++; if (!empty) out += line() }
    else if (t === '}' || t === ']') { level--; const open = tokens[i - 1]; out += (open === '{' || open === '[' ? '' : line()) + t }
    else if (t === ',') out += t + line()
    else if (t === ':') out += step ? ': ' : ':'
    else out += t
  })
  return out
}
function flat(v: { [k: string]: Value }, before = ''): Record<string, string> {
  return Object.entries(v).reduce<Record<string, string>>((o, [k, x]) => (isObject(x) && Object.keys(x).length ? { ...o, ...flat(x, `${before}${k}.`) } : { ...o, [before + k]: x === null ? '' : typeof x === 'object' ? json(x, '') : String(x) }), {})
}
export function write(v: Value, to: Format, c: Choices): string {
  const value = c.sort ? sorted(v) : v
  const step = c.small ? '' : c.indent === 'tab' ? '\t' : ' '.repeat(c.indent)
  if (to === 'json') return json(value, step)
  if (to === 'yaml') return stringify(value, { indent: c.indent === 'tab' ? 2 : c.indent, lineWidth: 0, aliasDuplicateObjects: false })
  if (to === 'csv') {
    const list = Array.isArray(value) ? value : isObject(value) ? (Object.values(value).length === 1 && Array.isArray(Object.values(value)[0]) ? (Object.values(value)[0] as Value[]) : [value]) : null
    if (!list?.length || !list.every(isObject)) throw new DataError('A table needs a list of items that each have named values. This is shaped differently')
    const rows = list.map((r) => flat(r))
    const names = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    return Papa.unparse({ fields: names, data: rows.map((r) => names.map((n) => r[n] ?? '')) }, { newline: '\n' })
  }
  const name = (k: string): string => { const n = k.replace(/[^\p{L}\p{N}_.-]/gu, '_'); return /^[\p{L}_]/u.test(n) ? n : `_${n}` }
  const legal = (x: Value): Value => typeof x === 'bigint' ? String(x) : Array.isArray(x) ? x.map(legal) : isObject(x) ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k === '#text' || k.startsWith('?') ? k : k.startsWith('@') ? `@${name(k.slice(1))}` : name(k), legal(y)])) : x
  const ready = legal(value)
  const roots = isObject(ready) ? Object.keys(ready).filter((k) => !k.startsWith('?')) : []
  const root = roots.length === 1 && !Array.isArray((ready as { [k: string]: Value })[roots[0]!]) ? ready : { root: Array.isArray(ready) ? { item: ready } : ready }
  const made = String(new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', format: !c.small, indentBy: step, suppressEmptyNode: true }).build(root)).trim()
  return made.startsWith('<?xml') ? made : `<?xml version="1.0" encoding="UTF-8"?>${c.small ? '' : '\n'}${made}`
}
export function convert(text: string, from: Format, to: Format, c: Choices): string {
  if (from === 'yaml' && to === 'yaml' && !c.sort) {
    // Working on the document itself keeps the comments.
    read(text, 'yaml')
    const doc = parseDocument(text)
    return doc.toString({ indent: c.indent === 'tab' ? 2 : c.indent, lineWidth: 0 })
  }
  const v = read(text, from)
  return from === 'json' && to === 'json' && !c.sort ? relayout(text, c.small ? '' : c.indent === 'tab' ? '\t' : ' '.repeat(c.indent)) : write(v, to, c)
}
