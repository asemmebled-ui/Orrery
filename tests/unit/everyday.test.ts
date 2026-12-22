import { describe, expect, it } from 'vitest'
import { compile, CONSTANTS, curve, MathError, show, ticks, type Setting } from '../../src/tools/calculator/calc'
import { contrast, fix, forms, fromHsl, fromOklch, harmony, hexOf, palette, read, rgbOf, shades, toHsl, toOklch } from '../../src/tools/colour-lab/colour'
import { convert, kindById, KINDS, pretty, readNumber, understand } from '../../src/tools/unit-converter/units'

describe('calculator', () => {
  const S: Setting = { degrees: false, vars: { ans: 7, r: 3 } }
  const run = (t: string, s = S): number => compile(t).run(s)
  it('follows the rules of arithmetic', () => {
    const cases: [string, number][] = [
      ['1+2*3', 7], ['(1+2)*3', 9], ['2^3^2', 512], ['-2^2', -4], ['(-2)^2', 4], ['2^-1', 0.5], ['10/4/5', 0.5], ['7-3-2', 2], ['5!', 120], ['3!!', 720], ['-3!', -6], ['2pi', 2 * Math.PI], ['3(4+1)2', 30], ['1/2pi', Math.PI / 2], ['50%', 0.5], ['80+10%', 88], ['80-10%', 72], ['200*10%', 20], ['80+2*10%', 80.2],
      ['.5+1.', 1.5], ['1e3+2E-1', 1000.2], ['0xff+0b11', 258], ['ans*2', 14], ['2r', 6], ['4×3÷2−1', 5], ['√(16)', 4], ['3²+2³', 17], ['--4', 4], ['2*-3', -6], ['1+2 3', 7]
    ]
    for (const [t, want] of cases) expect(run(t), t).toBeCloseTo(want, 12)
  })
  it('knows its functions, in degrees and radians', () => {
    const D = { ...S, degrees: true }
    expect([run('sin(30)', D), run('cos(90)', D), run('sin(180)', D), run('atan(1)', D), run('sin(pi/2)'), run('sin(pi)')]).toEqual([expect.closeTo(0.5, 12), 0, 0, 45, 1, 0])
    expect(run('tan(90)', D)).toBeNaN()
    for (const [t, want] of [['log(1000)', 3], ['log(8, 2)', 3], ['ln(e^2)', 2], ['root(-27, 3)', -3], ['nCr(52, 5)', 2598960], ['nPr(5, 2)', 20], ['gcd(84, 36, 60)', 12], ['lcm(4, 6)', 12], ['mod(-1, 5)', 4], ['mean(1, 2, 6)', 3], ['gamma(0.5)^2', Math.PI], ['0.5!', Math.sqrt(Math.PI) / 2], ['170!', 7.257415615307994e306], ['hypot(3, 4)', 5]] as const) expect(run(t) / want, t).toBeCloseTo(1, 10)
    expect(run('G*Mearth/Rearth^2')).toBeCloseTo(9.82, 2)
    expect(CONSTANTS['hbar']!.value).toBeCloseTo(CONSTANTS['h']!.value / (2 * Math.PI), 40)
    expect(CONSTANTS['pc']!.value / CONSTANTS['ly']!.value).toBeCloseTo(3.26156, 4)
    expect(1 / Math.sqrt(CONSTANTS['eps0']!.value * CONSTANTS['mu0']!.value) / CONSTANTS['c']!.value).toBeCloseTo(1, 9)
  })
  it('explains mistakes, and never runs what it is given as code', () => {
    const why = (t: string): string => { try { run(t) } catch (e) { return e instanceof MathError ? e.message : `CRASH ${String(e)}` } return 'fine' }
    for (const [t, m] of [['2+', /missing at the end/], ['(1+2', /closing bracket is missing/], ['1+2)', /closing bracket too many/], ['2 $ 3', /"\$" has no meaning/], ['sin 3', /needs brackets/], ['log()', /log takes/], ['speed*2', /"speed" is not known/], ['', /nothing to work out/], ['pi = 3', /already means/], ['1,2', /not expected/], [`${'('.repeat(300)}1`, /too many brackets/]] as const) expect(why(t), t).toMatch(m)
    for (const t of ['constructor(1)', '__proto__', 'toString()', 'process', 'this', 'hasOwnProperty(1)', 'alert(1)']) expect(why(t), t).toMatch(/not known|not expected|no meaning|needs brackets/)
    expect(compile('speed = 3*4')).toMatchObject({ sets: 'speed' })
  })
  it('prints honest digits', () => {
    expect([0.1 + 0.2, 1 / 3, 1e21, 123456789012, -0, 2 ** 0.5, 6.62607015e-34, NaN, -Infinity, -2.5].map(show)).toEqual(['0.3', '0.333333333333', '1e21', '123456789012', '0', '1.41421356237', '6.62607015e-34', 'Not a number', '−Infinity', '−2.5'])
  })
  it('draws breaks as breaks, and steep curves whole', () => {
    const v = { x0: -5, x1: 5, y0: -5, y1: 5 }
    const parts = (t: string): number => curve(compile(t, ['x']).run, S, v, 900).length
    expect([parts('x^3'), parts('sin(x)'), parts('1/x'), parts('tan(x)'), parts('sqrt(x)'), parts('100x'), parts('floor(x)')]).toEqual([1, 1, 2, 5, 1, 1, 10])
    expect(curve(compile('ln(x)', ['x']).run, S, v, 900)[0]![0]![0]).toBeGreaterThan(0)
    expect(ticks(-5, 5, 10)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5])
    expect(ticks(0, 0.7, 7)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7])
  })
})

describe('unit converter', () => {
  const c = (kind: string, n: number, from: string, to: string): number => convert(kindById(kind), from, to, n)
  it('agrees with published values', () => {
    const cases: [string, number, string, string, number][] = [
      ['length', 1, 'mi', 'km', 1.609344], ['length', 6, 'ft', 'm', 1.8288], ['length', 1, 'pc', 'ly', 3.261563777], ['length', 1, 'pc', 'au', 206264.806247], ['length', 1, 'ly', 'km', 9460730472580.8], ['mass', 1, 'kg', 'lb', 2.20462262185], ['mass', 938.27208943, 'mevc', 'dalton', 1.007276466], ['temperature', 212, 'f', 'c', 100], ['temperature', -40, 'c', 'f', -40], ['temperature', 0, 'k', 'c', -273.15], ['temperature', 1, 'evk', 'k', 11604.51812],
      ['speed', 100, 'kmh', 'mph', 62.1371192], ['area', 1, 'ac', 'm2', 4046.8564224], ['volume', 1, 'gal', 'l', 3.785411784], ['volume', 1, 'ukgal', 'ukpt', 8], ['energy', 1, 'kwh', 'kj', 3600], ['energy', 1, 'ha', 'ry', 2], ['energy', 1, 'ev', 'j', 1.602176634e-19], ['power', 1, 'hp', 'w', 745.69987], ['pressure', 1, 'atm', 'psi', 14.6959488], ['angle', 180, 'deg', 'rad', Math.PI], ['angle', 1, 'hra', 'deg', 15], ['data', 1, 'tib', 'gb', 1099.511627776], ['fuel', 30, 'mpg', 'l100', 7.84048611], ['fuel', 5, 'l100', 'kml', 20], ['magnetism', 1, 'tesla', 'gs', 1e4], ['time', 1, 'yr', 'd', 365.25], ['frequency', 1, 'evf', 'thz', 241.7989242], ['force', 1, 'kgf', 'lbf', 2.20462262]
    ]
    for (const [k, n, a, b, want] of cases) expect(c(k, n, a, b) / want, `${n} ${a} in ${b}`).toBeCloseTo(1, 8)
  })
  it('comes back to where it began, for every pair there is', () => {
    let pairs = 0
    for (const k of KINDS) { expect(new Set(k.units.map((x) => x.id)).size, k.id).toBe(k.units.length); for (const a of k.units) for (const b of k.units) { pairs++; expect(convert(k, b.id, a.id, convert(k, a.id, b.id, 12.5)) / 12.5, `${k.id} ${a.id} ${b.id}`).toBeCloseTo(1, 6) } }
    expect(pairs).toBeGreaterThan(1500)
  })
  it('understands what people type', () => {
    const u = (t: string): (string | number | null)[] | null => { const r = understand(t); return r && [r.kind.id, r.n, r.from, r.to] }
    expect(u('5 miles to km')).toEqual(['length', 5, 'mi', 'km'])
    expect(u('72f in c')).toEqual(['temperature', 72, 'f', 'c'])
    expect(u('1,500 lbs into kilograms')).toEqual(['mass', 1500, 'lb', 'kg'])
    expect(u('4,2 light years to parsec')).toEqual(['length', 4.2, 'ly', 'pc'])
    expect(u('4,2 ly to parsecs')).toEqual(['length', 4.2, 'ly', 'pc'])
    expect(u('13.6 eV to J')).toEqual(['energy', 13.6, 'ev', 'j'])
    expect(u('6e3 MeV')).toEqual(['energy', 6000, 'mev', null])
    expect(u('3 mW to MW')).toEqual(['power', 3, 'mw', 'mgw'])
    expect([u('hello'), u('5 miles to kg'), u('5')]).toEqual([null, null, null])
    expect(['1 234,5', '1,234.5', '-3', '2 × 10^3', '', 'x', '1,5'].map(readNumber)).toEqual([1234.5, 1234.5, -3, 2000, null, null, 1.5])
    expect([pretty(1234567.891), pretty(1.5e-9), pretty(3.085677581491367e16), pretty(0), pretty(NaN)]).toEqual(['1,234,567.89', '1.5 × 10^−9', '3.085678 × 10^16', '0', 'No such value'])
  })
})

describe('colour lab', () => {
  it('converts both ways without drifting', () => {
    for (let i = 0; i < 400; i++) { const c = [(i * 37) % 256, (i * 91) % 256, (i * 151) % 256] as [number, number, number]; const hex = hexOf(c); expect(hexOf(fromHsl(toHsl(c)))).toBe(hex); expect(hexOf(fromOklch(toOklch(c)))).toBe(hex) }
    expect(forms('#ff0000')).toEqual([['HEX', '#FF0000'], ['RGB', 'rgb(255 0 0)'], ['HSL', 'hsl(0 100% 50%)'], ['OKLCH', 'oklch(62.8% 0.2577 29.2)']])
    expect(toOklch(rgbOf('#808080'))[1]).toBeLessThan(1e-3)
  })
  it('reads every way of writing a colour', () => {
    expect(['#ABC', 'd9a441', 'rgb(217, 164, 65)', 'rgba(217 164 65 / 50%)', 'hsl(39 67% 55%)', 'oklch(62.8% 0.2577 29.2)', 'rgb(100% 0% 0%)', '#11223344', 'red-ish', '#12', 'rgb(1,2)'].map(read)).toEqual(['#aabbcc', '#d9a441', '#d9a441', '#d9a441', '#d9a33f', '#ff0001', '#ff0000', '#112233', null, null, null])
    expect(read('oklch(70% 0.5 150)')).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('makes orderly shades, and text that can be read', () => {
    const s = shades('#2d6a7a')
    expect(s).toContain('#2d6a7a')
    const light = s.map((h) => toOklch(rgbOf(h))[0])
    expect(light).toEqual([...light].sort((a, b) => b - a))
    expect(harmony('#d9a441', [180])).toHaveLength(2)
    for (const [t, b] of [['#777777', '#808080'], ['#d9a441', '#ffffff'], ['#223344', '#000000']] as const) for (const goal of [4.5, 7]) { const f = fix(t, b, goal); if (f) expect(contrast(f, b)).toBeGreaterThanOrEqual(goal); else expect(Math.max(contrast('#000000', b), contrast('#ffffff', b))).toBeLessThan(goal) }
  })
  it('finds the main colours of a picture', () => {
    const px = new Uint8Array(4 * 1000)
    for (let i = 0; i < 1000; i++) px.set(i < 600 ? [20 + (i % 5), 50, 90, 255] : i < 900 ? [217, 164 + (i % 4), 65, 255] : i < 990 ? [240, 240, 235, 255] : [255, 0, 0, 0], i * 4)
    const p = palette(px, 5)
    expect(p.slice(0, 3).map((x) => Math.round(x.share * 100))).toEqual([61, 30, 9])
    expect(contrast(p[0]!.hex, '#163259')).toBeLessThan(1.05)
    expect(palette(new Uint8Array(40), 5)).toEqual([])
  })
})
