import { mkdtempSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyPatch } from 'diff'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { contrast } from '../../src/shared/contrast'
import { strengthOf } from '../../src/shared/strength'
import { convert, DataError, guess, read, type Format } from '../../src/tools/data-formatter/data'
import { decode, encode, readJwt, type Code } from '../../src/tools/encoder/codes'
import { page, titleOf, toHtml } from '../../src/tools/markdown-editor/render'
import { bitsOf, make, pick, setsOf, timeToGuess, type Letters } from '../../src/tools/password-generator/make'
import words from '../../src/tools/password-generator/words.json'
import qr, { type Read } from '../../src/tools/qr-codes/backend'
import { matrix, svg, textOf } from '../../src/tools/qr-codes/qr'
import { explain, type Part } from '../../src/tools/regex-tester/explain'
import { findAll } from '../../src/tools/regex-tester/finder'
import { act, count } from '../../src/tools/text-cleaner/clean'
import { compare, folded, patch } from '../../src/tools/text-compare/diff'
import { ago, momentOf, offsetAt, offsetText, understand, week, zoneFor, zoneNames } from '../../src/tools/time-converter/time'
import { ask, runIn } from './helpers'

let dir = ''
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'orrery text 文字 ✒ ')) })
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('text compare', () => {
  const plain = { spaces: false, capitals: false }
  it('pairs changed lines and marks the words', () => {
    const rows = compare('one\ntwo tides\nthree\nfour', 'one\ntwo quiet tides\nthree\nnew\nfour\n', plain)!
    expect(rows.map((r) => [r.kind, r.left, r.right])).toEqual([['same', 1, 1], ['changed', 2, 2], ['same', 3, 3], ['added', null, 4], ['same', 4, 5]])
    expect(rows[1]!.b.filter((p) => p.changed).map((p) => p.text.trim())).toEqual(['quiet'])
    expect(rows[1]!.a.map((p) => p.text).join('')).toBe('two tides')
  })
  it('can ignore spaces and capitals, but shows the text as it is', () => {
    const rows = compare('Hello   World\r\nx', 'hello world\nx', { spaces: true, capitals: true })!
    expect(rows.map((r) => r.kind)).toEqual(['same', 'same'])
    expect([rows[0]!.a[0]!.text, rows[0]!.b[0]!.text]).toEqual(['Hello   World', 'hello world'])
    expect(compare('', '', plain)).toEqual([])
    expect(compare('', 'a', plain)!.map((r) => r.kind)).toEqual(['added'])
  })
  it('loses no line, folds what is the same, and makes a patch that works', () => {
    const a = Array.from({ length: 60 }, (_, i) => `line ${i}`)
    const b = a.map((l, i) => (i === 30 ? 'changed' : l)).filter((_, i) => i !== 50)
    const rows = compare(a.join('\n'), b.join('\n'), plain)!
    expect(rows.filter((r) => r.left !== null).map((r) => r.a.map((p) => p.text).join(''))).toEqual(a)
    expect(rows.filter((r) => r.right !== null).map((r) => r.b.map((p) => p.text).join(''))).toEqual(b)
    expect(folded(rows).filter((r) => 'gap' in r).map((r) => ('gap' in r ? r.gap : 0))).toEqual([27, 13, 6])
    expect(applyPatch(a.join('\n'), patch(a.join('\n'), b.join('\n'), ['a', 'b']))).toBe(b.join('\n'))
  })
})

describe('data formatter', () => {
  const c = { indent: 2 as const, sort: false, small: false }
  const fault = (text: string, f: Format): [string, number | null, number | null] => { try { read(text, f) } catch (e) { if (e instanceof DataError) return [e.message, e.line, e.column] } return ['fine', null, null] }
  it('lays JSON out again without touching a single value', () => {
    const odd = '{"id":12345678901234567890,"price":1.10,"e":1E5,"a":[],"o":{},"a":[1,2],"t":"x, {y}: \\"z\\"\\u00e9"}'
    const nice = convert(odd, 'json', 'json', c)
    expect(nice).toBe('{\n  "id": 12345678901234567890,\n  "price": 1.10,\n  "e": 1E5,\n  "a": [],\n  "o": {},\n  "a": [\n    1,\n    2\n  ],\n  "t": "x, {y}: \\"z\\"\\u00e9"\n}')
    expect(convert(nice, 'json', 'json', { ...c, small: true })).toBe(odd)
    expect(convert('{"b":1,"a":{"d":1,"c":12345678901234567890}}', 'json', 'json', { ...c, sort: true, small: true })).toBe('{"a":{"c":12345678901234567890,"d":1},"b":1}')
  })
  it('says what is wrong and where', () => {
    expect(fault('{\n  "a": 1,\n}', 'json')).toEqual(['There is a comma after the last item', 3, 1])
    expect(fault("{'a': 1}", 'json')).toEqual(['JSON needs double quotes, not single ones', 1, 2])
    expect(fault('{"a": 1 "b": 2}', 'json')).toEqual(['A comma or a closing bracket is missing before this', 1, 9])
    expect(fault('{"a": [1, 2', 'json')[0]).toMatch(/ends too early/)
    expect(fault('a: 1\n b: 2', 'yaml').slice(1)).not.toContain(null)
    expect(fault('a,b\n1,2,3', 'csv')).toEqual(['This row has 3 cells, but the first row names 2', 2, null])
    expect(fault('<a>\n<b></a>', 'xml')[1]).toBe(2)
    expect(fault(`a: &a [x,x,x,x,x,x,x,x,x]\n${'bcdefghi'.split('').map((k, i) => `${k}: &${k} [${Array(9).fill(`*${'abcdefgh'[i]}`).join(',')}]`).join('\n')}`, 'yaml')[0]).toMatch(/fill the memory/)
  })
  it('converts both ways and loses nothing that fits', () => {
    const data = [{ name: 'Mito', age: 16, note: 'says "hi", often' }, { name: '港', age: 17, note: 'two\nlines' }]
    for (const f of ['yaml', 'csv'] as const) expect(read(convert(JSON.stringify(data), 'json', f, c), f)).toEqual(data)
    const xml = convert('{"book":{"@id":"7","title":"Tides & dusk","page":["1","2"]}}', 'json', 'xml', c)
    expect(xml).toContain('<title>Tides &amp; dusk</title>')
    expect(read(xml, 'xml')).toMatchObject({ book: { '@id': '7', title: 'Tides & dusk', page: ['1', '2'] } })
    expect(convert('id,zip,ok\n1,007,true\n12345678901234567890,1.50,no', 'csv', 'json', { ...c, small: true })).toBe('[{"id":1,"zip":"007","ok":true},{"id":"12345678901234567890","zip":"1.50","ok":"no"}]')
    expect(convert('[{"a":{"b":1,"c":[1,2]}},{"d":null}]', 'json', 'csv', c)).toBe('a.b,a.c,d\n1,"[1,2]",\n,,')
    expect(convert('n: 12345678901234567890', 'yaml', 'json', { ...c, small: true })).toBe('{"n":12345678901234567890}')
    expect(() => convert('[1,2]', 'json', 'csv', c)).toThrow(/table needs a list/)
    expect(convert('# keep me\nb:   1\na: [ 1,2 ]', 'yaml', 'yaml', c)).toContain('# keep me')
  })
  it('recognises what it is given', () => {
    expect(['{"a":1}', '[1', '<?xml?><a/>', 'a: 1\nb: 2', 'x,y\n1,2', 'name;age\na;1'].map(guess)).toEqual(['json', 'json', 'xml', 'yaml', 'csv', 'csv'])
  })
})

describe('encoder', () => {
  it('goes there and back in every code', () => {
    for (const t of ['', 'plain', 'Tide & <b>"dusk"</b> \'x\'', '港の夕方 🌅', 'a+b=c/d?e%20', 'x'.repeat(40_000)]) for (const as of ['base64', 'base64url', 'url', 'hex'] as Code[]) expect(decode(encode(t, as), as), as).toMatchObject({ ok: true, text: t })
    expect([encode('hi 港', 'base64'), encode('??>', 'base64url'), encode('a b&c', 'url'), encode('<港>', 'html'), encode('港', 'hex')]).toEqual(['aGkg5riv', 'Pz8-', 'a%20b%26c', '&lt;港&gt;', 'e6 b8 af'])
  })
  it('accepts messy input and explains the rest', () => {
    expect(decode(' aGk\ng5riv ', 'base64')).toMatchObject({ text: 'hi 港' })
    expect(decode('0x68, 0x69', 'hex')).toMatchObject({ text: 'hi' })
    expect(decode('/9j/', 'base64')).toMatchObject({ ok: true, text: 'ff d8 ff', note: expect.stringContaining('not text') as string })
    for (const [t, as] of [['a*b', 'base64'], ['a', 'base64'], ['%E6%B8', 'url'], ['%', 'url'], ['xyz', 'hex'], ['abc', 'hex']] as const) expect(decode(t, as), t).toMatchObject({ ok: false })
  })
  it('reads a token', () => {
    const t = `Bearer ${encode('{"alg":"HS256"}', 'base64url')}.${encode('{"name":"港","exp":1800000000}', 'base64url')}.c2ln`
    expect(readJwt(t)).toMatchObject({ header: { alg: 'HS256' }, payload: { name: '港' }, times: [{ name: 'Runs out', at: 1_800_000_000_000 }] })
    expect([typeof readJwt('a.b'), typeof readJwt('a.b.c')]).toEqual(['string', 'string'])
  })
})

describe('text cleaner', () => {
  it('does what each button says', () => {
    const cases: [string, string, string][] = [
      ['sentence', 'HELLO THERE. it is i, TOM! ok\nnew line', 'Hello there. It is I, tom! Ok\nNew line'], ['title', 'the lord of the rings', 'The Lord of the Rings'], ['title', "don't stop", "Don't Stop"], ['snake', 'Hello World helloWorld-2', 'hello_world_hello_world_2'], ['camel', 'Hello big-World', 'helloBigWorld'],
      ['tidy', '  a   b\t c  \n d ', 'a b c\nd'], ['blank', 'a\n\n  \nb', 'a\nb'], ['join', 'one\ntwo\n\nthree-\nfour', 'one two\n\nthreefour'], ['invisible', 'a\u200bb\u00a0c\ufeff', 'ab c'], ['quotes', '“a” ‘b’ – …', '"a" \'b\' - ...'],
      ['az', 'item 10\nItem 9\nábc', 'ábc\nItem 9\nitem 10'], ['dedupe', 'a\nb\na\nA', 'a\nb\nA'], ['number', 'x\ny', '1. x\n2. y'], ['reverse', 'a\r\nb', 'b\na'], ['upper', 'straße é', 'STRASSE É']
    ]
    for (const [id, from, to] of cases) expect(act(id, from), id).toBe(to)
  })
  it('counts words in any language, and an emoji as one', () => {
    expect(count('Two words. Three more words!\n\nNew paragraph 👨‍👩‍👧')).toMatchObject({ words: 7, lines: 3, sentences: 3, paragraphs: 2 })
    expect(count('👨‍👩‍👧é').letters).toBe(2)
    expect(count('私は港が好きです').words).toBeGreaterThan(3)
    expect(count('')).toMatchObject({ words: 0, letters: 0, lines: 0, paragraphs: 0 })
  })
})

describe('regex tester', () => {
  const flat = (p: Part[]): string => p.map((x) => x.says + (x.inside ? ` [${flat(x.inside)}]` : '')).join('; ')
  it('explains patterns in words', () => {
    expect(flat(explain(String.raw`^(\d{4})-(?<month>\d\d?)$`, ''))).toBe('the start of the text; group 1 remembers [a digit, exactly 4 times]; "-"; group 2, called "month", remembers [a digit; a digit, once or not at all]; the end of the text')
    expect(flat(explain('cats?|dogs+?', 'm'))).toBe('either ["cat"; "s", once or not at all]; or ["dog"; "s", once or more, as few as possible]')
    expect(flat(explain(String.raw`[^a-z\d_]*(?!x)(?:ab){2,}\1\bé.`, 's'))).toBe('any character except a to z, a digit or "_", any number of times, or not at all; only if this does not come next ["x"]; together, 2 times or more ["ab"]; the same text that group 1 found; the edge of a word; "é"; any character')
    expect(flat(explain(String.raw`\p{Lu}\u{1F305}\x41`, 'u'))).toBe('a capital letter in any language; the character "🌅"; the character "A"')
  })
  it('accounts for every character of real patterns', () => {
    for (const s of [String.raw`^[\w.+-]+@[\w-]+\.[\w.]+$`, String.raw`(?<=\$)\d+(?:\.\d\d)?`, String.raw`(a|b(c|d)*)+|[\]\\]`, '[]', '[^]', 'a{,3}', String.raw`(?<y>\d+)\k<y>`]) { new RegExp(s); expect(explain(s, '').map((p) => p.raw).join(s.includes('|') && !s.startsWith('(?') ? '|' : ''), s).toBe(s) }
  })
  it('finds, groups and replaces', () => {
    expect(findAll({ source: '(?<k>\\w)=(\\d)?', flags: 'g', text: 'a=1 b=', replace: '$<k>:$2;' })).toEqual({ more: false, replaced: 'a:1; b:;', hits: [{ at: 0, text: 'a=1', groups: ['a', '1'], names: { k: 'a' } }, { at: 4, text: 'b=', groups: ['b', null], names: { k: 'b' } }] })
    expect(findAll({ source: '', flags: 'g', text: 'ab', replace: null }).hits).toHaveLength(3)
    expect(findAll({ source: 'a', flags: '', text: 'aa', replace: 'b' })).toMatchObject({ hits: [{ at: 0 }], replaced: 'ba' })
  })
})

describe('markdown', () => {
  it('renders maths and leaves money alone', () => {
    const html = toHtml('# Tides\n\nIt cost $5 and $10. Energy is $E = mc^2$.\n\n$$\n\\int_0^1 x\\,dx = \\frac{1}{2}\n$$\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\n`$not$`')
    expect(html).toContain('It cost $5 and $10.')
    expect(html.match(/<math/g)).toHaveLength(2)
    expect(html).toContain('<mfrac>')
    expect(html).toContain('<table>')
    expect(html).toContain('<code>$not$</code>')
    expect(toHtml('$\\nope{$')).toContain('nope')
    expect(html).not.toMatch(/ style=/)
  })
  it('makes a page that stands alone', () => {
    expect(titleOf('text\n## The *last* ferry ##\n')).toBe('The last ferry')
    const p = page('A <b> & "c"', '<p>x</p>')
    expect(p).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot;</title>')
    expect(p).not.toMatch(/<script|<link/)
  })
})

describe('QR codes', () => {
  const back = async (name: string, image: Buffer): Promise<Read[]> => { const p = join(dir, name); writeFileSync(p, image); return (await ask(dir, qr, 'read', { path: p })).data }
  it('makes codes that a different program reads back exactly', async () => {
    for (const text of ['https://example.com/?q=港', textOf({ kind: 'wifi', name: 'Café;net', password: 'a:b\\c"', hidden: true }), textOf({ kind: 'contact', name: 'Mari van Dijk', phone: '+81 90', email: 'm@example.com', site: '' }), 'x'.repeat(1200)]) {
      const m = matrix(text, 'M')!
      const [r] = await back('code.png', await sharp(Buffer.from(svg(m, '#102030', '#ffffff', 900))).png().toBuffer())
      expect(r).toMatchObject({ text, format: 'QRCode' })
    }
    expect(textOf({ kind: 'wifi', name: 'Café;net', password: 'a:b\\c"', hidden: true })).toBe('WIFI:T:WPA;S:Café\\;net;P:a\\:b\\\\c\\";H:true;;')
    expect([matrix('', 'M'), matrix('x'.repeat(3000), 'H')]).toEqual([null, null])
  }, 30_000)
  it('reads turned, small, inverted and several codes from a photo', async () => {
    const one = (t: string, s = 300, d = '#000000', l = '#ffffff'): Promise<Buffer> => sharp(Buffer.from(svg(matrix(t, 'M')!, d, l, s))).png().toBuffer()
    const scene = sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#8a9a78', noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).composite([{ input: await sharp(await one('first')).rotate(17, { background: '#8a9a78' }).toBuffer(), left: 100, top: 120 }, { input: await one('second', 200), left: 1100, top: 600 }])
    expect((await back('写真 scene.jpg', await scene.jpeg({ quality: 70 }).toBuffer())).map((r) => r.text).sort()).toEqual(['first', 'second'])
    expect((await back('dark.png', await one('inverted', 300, '#ffffff', '#000000'))).map((r) => r.text)).toEqual(['inverted'])
    expect(await back('none.png', await sharp({ create: { width: 300, height: 300, channels: 3, background: '#777' } }).png().toBuffer())).toEqual([])
    expect((await ask(dir, qr, 'read', { path: (writeFileSync(join(dir, 'no.png'), 'no'), join(dir, 'no.png')) })).end).toMatchObject({ message: 'This picture could not be read.' })
  }, 30_000)
  it('saves PNG and SVG, and refuses drawings that are not its own', async () => {
    const drawing = svg(matrix('save me', 'Q')!, '#000000', '#ffffff', 512)
    const png = await runIn(dir, qr, [], { name: '港 code', kind: 'png', svg: drawing }, 'qr')
    expect(await sharp(png.outputs[0]!).metadata()).toMatchObject({ format: 'png', width: 512, height: 512 })
    expect((await runIn(dir, qr, [], { name: 'x', kind: 'svg', svg: drawing }, 'qr')).made).toContain('x.svg')
    expect((await runIn(dir, qr, [], { name: 'x', kind: 'svg', svg: drawing.replace('<path', '<script/><path') }, 'no')).end.type).toBe('failed')
  })
})

describe('password generator', () => {
  const L: Letters = { kind: 'letters', length: 16, upper: true, digits: true, signs: true, clear: false }
  it('is even, honours every choice, and never repeats', () => {
    const seen = new Array<number>(7).fill(0)
    for (let i = 0; i < 70_000; i++) seen[pick(7)]!++
    // Chi-squared with 6 degrees of freedom: above 30 would happen once in 25,000 runs.
    expect(seen.reduce((s, n) => s + (n - 10_000) ** 2 / 10_000, 0)).toBeLessThan(30)
    const all = Array.from({ length: 2000 }, () => make(L, words))
    expect(new Set(all).size).toBe(2000)
    for (const p of all) expect(p.length === 16 && setsOf(L).every((s) => [...p].some((c) => s.includes(c)))).toBe(true)
    expect(Array.from({ length: 300 }, () => make({ ...L, clear: true, length: 4 }, words)).join('')).not.toMatch(/[Il1|O0o]/)
    expect(make({ ...L, upper: false, digits: false, signs: false, length: 40 }, words)).toMatch(/^[a-z]{40}$/)
    expect(() => pick(0)).toThrow()
  })
  it('makes passphrases from the full list, and tells the truth about strength', () => {
    expect([words.length, new Set(words).size]).toEqual([7776, 7776])
    expect(make({ kind: 'words', count: 5, between: '-', capital: true, digit: false }, words)).toMatch(/^([A-Z][a-z-]+-){4}[A-Z][a-z-]+$/)
    expect(bitsOf({ kind: 'words', count: 6, between: ' ', capital: false, digit: false }, 7776)).toBeCloseTo(77.5, 1)
    expect(bitsOf({ ...L, upper: false, digits: false, signs: false, length: 10 }, 7776)).toBeCloseTo(47, 0)
    expect([timeToGuess(20), timeToGuess(50), timeToGuess(77.5), timeToGuess(200)]).toEqual(['less than a second', 'about 2 hours', 'about 34 thousand years', 'longer than the universe has existed'])
    expect(['password123', 'aaaaaaaaaaaa', 'Tr0ub4dor&3', 'lantern ferry copper dusk harbour moss', 'x7#Kp2!vQz9@Lm4$'].map((p) => strengthOf(p).level)).toEqual([0, 0, 1, 4, 4])
  })
})

describe('time converter', () => {
  const T = Date.UTC(2026, 11, 22, 15, 4, 5)
  it('tells timestamps apart by size', () => {
    for (const [t, as] of [['1797951845', 'seconds'], ['1797951845000', 'milliseconds'], ['1797951845000000', 'microseconds'], ['1797951845000000000', 'nanoseconds']] as const) expect(understand(t, 'UTC')).toEqual({ at: T, as: `${as} since 1970` })
    expect(understand('-1', 'UTC')!.at).toBe(-1000)
    expect(understand('2026-12-22 15:04:05', 'Asia/Tokyo')!.at).toBe(T - 9 * 3_600_000)
    expect(understand('2026-12-22T15:04:05Z', 'Asia/Tokyo')!.at).toBe(T)
    expect(['', 'soon', '2026-02-30', '99999999999999999999999'].map((t) => understand(t, 'UTC'))).toEqual([null, null, null, null])
  })
  it('knows the hours that clocks skip and repeat', () => {
    expect(momentOf('Europe/Amsterdam', '2026-03-29 02:30')).toEqual({ at: Date.UTC(2026, 2, 29, 1, 30), twice: false, skipped: true })
    expect(momentOf('Europe/Amsterdam', '2026-10-25 02:30')).toEqual({ at: Date.UTC(2026, 9, 25, 0, 30), twice: true, skipped: false })
    expect(momentOf('America/New_York', '2026-07-04 09:00')!.at).toBe(Date.UTC(2026, 6, 4, 13))
    expect([offsetText(offsetAt('Asia/Kathmandu', T)), offsetText(offsetAt('America/St_Johns', T)), offsetText(offsetAt('UTC', T))]).toEqual(['UTC+5:45', 'UTC−3:30', 'UTC+0'])
    for (const z of ['Europe/Amsterdam', 'Asia/Tokyo', 'Australia/Lord_Howe', 'America/Sao_Paulo']) for (let i = 0; i < 40; i++) { const at = Date.UTC(1975 + i, (i * 5) % 12, 1 + (i % 28), i % 24, 17); const wall = new Date(at + offsetAt(z, at)).toISOString().slice(0, 19); const m = momentOf(z, wall)!; expect(m.twice || m.at === at, `${z} ${wall}`).toBe(true) }
  })
  it('finds places under the names people use', () => {
    const all = zoneNames()
    expect(['kathmandu', 'Kolkata', 'kyiv', 'Beijing', 'san francisco', 'utc', 'New York', 'Asia/Tokyo', 'tok'].map((t) => zoneFor(t, all))).toEqual(['Asia/Kathmandu', 'Asia/Kolkata', 'Europe/Kyiv', 'Asia/Shanghai', 'America/Los_Angeles', 'UTC', 'America/New_York', 'Asia/Tokyo', null])
    for (const z of all) expect(Number.isFinite(offsetAt(z, T)), z).toBe(true)
  })
  it('gives weeks and distances', () => {
    expect([week(Date.UTC(2026, 11, 31), 'UTC'), week(Date.UTC(2027, 0, 1), 'UTC'), week(Date.UTC(2024, 11, 30), 'UTC')]).toEqual([{ year: 2026, week: 53 }, { year: 2026, week: 53 }, { year: 2025, week: 1 }])
    expect([ago(T - 90_000, T), ago(T + 3 * 86_400_000, T), ago(T, T)]).toEqual(['1 minute ago', 'in 3 days', 'now'])
  })
})
it('measures contrast as the standard does', () => { expect([contrast('#000000', '#ffffff'), contrast('#777777', '#ffffff'), contrast('#ff0000', '#ff0000')].map((n) => Math.round(n * 100) / 100)).toEqual([21, 4.48, 1]) })
