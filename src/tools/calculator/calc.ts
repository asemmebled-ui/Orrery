/** Numbers known to science, with their CODATA 2022 or exact SI values. */
export const CONSTANTS: Record<string, { value: number; name: string; unit: string }> = {
  pi: { value: Math.PI, name: 'Pi', unit: '' }, e: { value: Math.E, name: "Euler's number", unit: '' }, tau: { value: 2 * Math.PI, name: 'Tau, two pi', unit: '' }, phi: { value: (1 + Math.sqrt(5)) / 2, name: 'Golden ratio', unit: '' },
  c: { value: 299792458, name: 'Speed of light', unit: 'm/s' }, G: { value: 6.6743e-11, name: 'Gravitational constant', unit: 'm³/(kg s²)' }, h: { value: 6.62607015e-34, name: 'Planck constant', unit: 'J s' }, hbar: { value: 1.054571817e-34, name: 'Reduced Planck constant', unit: 'J s' },
  kB: { value: 1.380649e-23, name: 'Boltzmann constant', unit: 'J/K' }, NA: { value: 6.02214076e23, name: 'Avogadro constant', unit: '1/mol' }, R: { value: 8.314462618, name: 'Gas constant', unit: 'J/(mol K)' }, qe: { value: 1.602176634e-19, name: 'Elementary charge', unit: 'C' },
  me: { value: 9.1093837139e-31, name: 'Electron mass', unit: 'kg' }, mp: { value: 1.67262192595e-27, name: 'Proton mass', unit: 'kg' }, eps0: { value: 8.8541878188e-12, name: 'Vacuum permittivity', unit: 'F/m' }, mu0: { value: 1.25663706127e-6, name: 'Vacuum permeability', unit: 'N/A²' },
  sigma: { value: 5.670374419e-8, name: 'Stefan-Boltzmann constant', unit: 'W/(m² K⁴)' }, g: { value: 9.80665, name: 'Standard gravity', unit: 'm/s²' }, AU: { value: 149597870700, name: 'Astronomical unit', unit: 'm' }, ly: { value: 9460730472580800, name: 'Light year', unit: 'm' }, pc: { value: 3.085677581491367e16, name: 'Parsec', unit: 'm' },
  Msun: { value: 1.988416e30, name: 'Mass of the Sun', unit: 'kg' }, Mearth: { value: 5.972168e24, name: 'Mass of the Earth', unit: 'kg' }, Rearth: { value: 6371000, name: 'Mean radius of the Earth', unit: 'm' }, Rsun: { value: 6.957e8, name: 'Radius of the Sun', unit: 'm' }
}
export class MathError extends Error { constructor(message: string, readonly at: number) { super(message) } }
export interface Setting { degrees: boolean; vars: Record<string, number> }
type Fn = (s: Setting) => number

/** Factorials of whole numbers, and the gamma function in between, by Lanczos' method. */
function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x))
  const p = [0.9999999999998099, 676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7]
  const y = x - 1
  const t = y + 7.5
  return Math.sqrt(2 * Math.PI) * t ** (y + 0.5) * Math.exp(-t) * p.slice(1).reduce((a, v, i) => a + v / (y + i + 1), p[0]!)
}
const factorial = (n: number): number => { if (n < 0 && Number.isInteger(n)) return NaN; if (Number.isInteger(n) && n <= 170) { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r } return gamma(n + 1) }
/** Sines of 180° and the like come out as exactly 0 instead of a leftover of 1e-16. */
const neat = (v: number): number => (Math.abs(v) < 1e-15 ? 0 : v)
const turn = (f: (r: number) => number) => (x: number, s: Setting): number => neat(f(s.degrees ? ((x % 360) * Math.PI) / 180 : x))
const back = (f: (v: number) => number) => (x: number, s: Setting): number => (s.degrees ? (f(x) * 180) / Math.PI : f(x))
const gcd = (a: number, b: number): number => { let [x, y] = [Math.abs(a), Math.abs(b)]; while (y) [x, y] = [y, x % y]; return x }
const F: Record<string, { args: [number, number]; run: (a: number[], s: Setting) => number }> = {}
const one = (name: string, f: (x: number, s: Setting) => number): void => { F[name] = { args: [1, 1], run: (a, s) => f(a[0]!, s) } }
for (const n of ['sqrt', 'cbrt', 'abs', 'exp', 'floor', 'ceil', 'round', 'sign', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'trunc'] as const) one(n, (x) => Math[n](x))
one('ln', Math.log); one('log2', Math.log2); one('sin', turn(Math.sin)); one('cos', turn(Math.cos)); one('gamma', gamma); one('fact', factorial)
one('tan', (x, s) => { const c = turn(Math.cos)(x, s); return c === 0 ? NaN : turn(Math.sin)(x, s) / c })
one('asin', back(Math.asin)); one('acos', back(Math.acos)); one('atan', back(Math.atan))
F['log'] = { args: [1, 2], run: (a) => (a[1] === undefined ? Math.log10(a[0]!) : Math.log(a[0]!) / Math.log(a[1])) }
F['atan2'] = { args: [2, 2], run: (a, s) => back((v) => v)(Math.atan2(a[0]!, a[1]!), s) }
F['root'] = { args: [2, 2], run: ([x, n]) => (x! < 0 && Math.abs(n! % 2) === 1 ? -((-x!) ** (1 / n!)) : x! ** (1 / n!)) }
F['min'] = { args: [1, 99], run: (a) => Math.min(...a) }; F['max'] = { args: [1, 99], run: (a) => Math.max(...a) }; F['mean'] = { args: [1, 99], run: (a) => a.reduce((x, y) => x + y, 0) / a.length }; F['sum'] = { args: [1, 99], run: (a) => a.reduce((x, y) => x + y, 0) }; F['hypot'] = { args: [1, 99], run: (a) => Math.hypot(...a) }
F['mod'] = { args: [2, 2], run: ([a, b]) => ((a! % b!) + b!) % b! }; F['gcd'] = { args: [2, 99], run: (a) => a.reduce(gcd) }; F['lcm'] = { args: [2, 99], run: (a) => a.reduce((x, y) => Math.abs(x * y) / gcd(x, y)) }
F['nCr'] = { args: [2, 2], run: ([n, k]) => { if (k! < 0 || k! > n! || !Number.isInteger(n!) || !Number.isInteger(k!)) return NaN; let r = 1; for (let i = 1; i <= Math.min(k!, n! - k!); i++) r = (r * (n! - i + 1)) / i; return Math.round(r) } }
F['nPr'] = { args: [2, 2], run: ([n, k]) => { let r = 1; for (let i = 0; i < k!; i++) r *= n! - i; return r } }
export const FUNCTIONS = Object.keys(F)

type Token = { t: 'num'; v: number; at: number } | { t: 'name'; v: string; at: number } | { t: 'op'; v: string; at: number }
function tokens(text: string): Token[] {
  const out: Token[] = []
  const tidy = text.replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, ' pi ').replace(/√/g, 'sqrt').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\*\*/g, '^')
  const re = /\s*(?:(0x[\da-f]+|0b[01]+|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)|([a-z][a-z\d_]*)|([-+*/^(),!%=]))/giy
  const end = tidy.trimEnd().length
  while (re.lastIndex < end) {
    const at = re.lastIndex
    const m = re.exec(tidy)
    if (!m) throw new MathError(`"${tidy.slice(at).trimStart()[0]}" has no meaning here`, at)
    if (m[1]) out.push({ t: 'num', v: Number(m[1]), at }); else if (m[2]) out.push({ t: 'name', v: m[2], at }); else out.push({ t: 'op', v: m[3]!, at })
  }
  return out
}

/** Reads a sum into a function that can be run many times. Nothing typed here is ever run as program code. */
export function compile(text: string, free: string[] = []): { run: Fn; sets: string | null; names: string[] } {
  const list = tokens(text)
  let i = 0
  let depth = 0
  const names = new Set<string>()
  const peek = (v?: string): boolean => { const x = list[i]; return x !== undefined && (v === undefined || (x.t === 'op' && x.v === v)) }
  const fail = (m: string): never => { throw new MathError(m, list[i]?.at ?? text.length) }
  const want = (v: string): void => { if (!peek(v)) fail(v === ')' ? 'A closing bracket is missing' : `"${v}" was expected`); i++ }
  let sets: string | null = null
  if (list[0]?.t === 'name' && list[1]?.t === 'op' && list[1].v === '=') {
    sets = list[0].v
    if (sets in CONSTANTS || sets in F || sets === 'ans' || free.includes(sets)) throw new MathError(`"${sets}" already means something else. Choose another name`, 0)
    i = 2
  }
  const sum = (): Fn => {
    if (++depth > 200) fail('There are too many brackets inside each other')
    let a = product()
    while (peek('+') || peek('-')) {
      const minus = list[i++]!.v === '-'
      const x = a
      const from = i
      const b = product()
      // "80 + 10%" means ten percent more, as on every pocket calculator.
      const percent = list[i - 1]?.t === 'op' && list[i - 1]!.v === '%' && i - from === 2
      a = percent ? (s) => x(s) * (1 + (minus ? -1 : 1) * b(s)) : minus ? (s) => x(s) - b(s) : (s) => x(s) + b(s)
    }
    depth--
    return a
  }
  const product = (): Fn => {
    let a = signed()
    for (;;) {
      const x = a
      if (peek('*')) { i++; const b = signed(); a = (s) => x(s) * b(s) } else if (peek('/')) { i++; const b = signed(); a = (s) => x(s) / b(s) }
      // 2pi and 3(4 + 1) multiply without a sign.
      else if (list[i] && (list[i]!.t !== 'op' || peek('('))) { const b = power(); a = (s) => x(s) * b(s) } else return a
    }
  }
  const signed = (): Fn => { if (peek('-')) { i++; const a = signed(); return (s) => -a(s) } if (peek('+')) { i++; return signed() } return power() }
  const power = (): Fn => { const a = after(); if (!peek('^')) return a; i++; const b = signed(); return (s) => a(s) ** b(s) }
  const after = (): Fn => { let a = atom(); for (;;) { const x = a; if (peek('!')) { i++; a = (s) => factorial(x(s)) } else if (peek('%')) { i++; a = (s) => x(s) / 100 } else return a } }
  const atom = (): Fn => {
    const x = list[i]
    if (!x) return fail('Something is missing at the end')
    if (x.t === 'num') { i++; return () => x.v }
    if (x.t === 'op') { if (x.v !== '(') return fail(`"${x.v}" was not expected here`); i++; const a = sum(); want(')'); return a }
    i++
    const f = Object.hasOwn(F, x.v) ? F[x.v]! : null
    if (f) {
      if (!peek('(')) { i--; return fail(`${x.v} needs brackets, as in ${x.v}(2)`) }
      i++
      const args: Fn[] = []
      if (!peek(')')) do { args.push(sum()) } while (peek(',') && i++ >= 0)
      want(')')
      if (args.length < f.args[0] || args.length > f.args[1]) throw new MathError(`${x.v} takes ${f.args[0] === f.args[1] ? f.args[0] : `${f.args[0]} or more`} ${f.args[1] === 1 ? 'number' : 'numbers'}`, x.at)
      return (s) => f.run(args.map((a) => a(s)), s)
    }
    names.add(x.v)
    if (free.includes(x.v)) return (s) => s.vars[x.v]!
    return (s) => { if (Object.hasOwn(s.vars, x.v)) return s.vars[x.v]!; if (Object.hasOwn(CONSTANTS, x.v)) return CONSTANTS[x.v]!.value; throw new MathError(`"${x.v}" is not known. Set it first, as in ${x.v} = 5`, x.at) }
  }
  if (!list.length) throw new MathError('There is nothing to work out', 0)
  const run = sum()
  if (i < list.length) fail(peek(')') ? 'There is a closing bracket too many' : `"${String(list[i]!.v)}" was not expected here`)
  return { run, sets, names: [...names] }
}
/** Twelve honest digits. The rest of a computer's number is rounding noise. */
export function show(n: number): string {
  if (Number.isNaN(n)) return 'Not a number'
  if (!Number.isFinite(n)) return n > 0 ? 'Infinity' : '−Infinity'
  const size = Math.abs(n)
  if (Number.isInteger(n) && size < 1e15) return n === 0 ? '0' : String(n).replace('-', '−')
  const s = size !== 0 && (size < 1e-6 || size >= 1e15) ? n.toExponential(11).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(n.toPrecision(12)))
  return s.replace(/^-/, '−')
}

export interface View { x0: number; x1: number; y0: number; y1: number }
/** Points of a curve, with a gap wherever it breaks or shoots off, so no false upright lines are drawn. */
export function curve(run: Fn, base: Setting, v: View, width: number): [number, number][][] {
  const at = (x: number): number => { try { return run({ ...base, vars: { ...base.vars, x } }) } catch { return NaN } }
  const tall = v.y1 - v.y0
  const out: [number, number][][] = [[]]
  const n = Math.min(4000, Math.max(200, Math.round(width * 1.5)))
  let last: [number, number] | null = null
  for (let i = 0; i <= n; i++) {
    const x = v.x0 + ((v.x1 - v.x0) * i) / n
    const y = at(x)
    if (!Number.isFinite(y)) { if (out.at(-1)!.length) out.push([]); last = null; continue }
    if (last && Math.abs(y - last[1]) > tall * 0.02) {
      // Halve the gap again and again, always following the bigger jump. A steep climb melts away, a break stays.
      let [xa, ya, xb, yb] = [last[0], last[1], x, y]
      for (let k = 0; k < 12 && Number.isFinite(ya) && Number.isFinite(yb); k++) { const xm = (xa + xb) / 2; const ym = at(xm); if (!Number.isFinite(ym) || Math.abs(ym - ya) > Math.abs(yb - ym)) { xb = xm; yb = ym } else { xa = xm; ya = ym } }
      if (!(Math.abs(yb - ya) < Math.abs(y - last[1]) * 0.25)) out.push([])
    }
    out.at(-1)!.push([x, y])
    last = [x, y]
  }
  return out.filter((p) => p.length > 1)
}
export const ticks = (from: number, to: number, about: number): number[] => { const raw = (to - from) / about; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 5, 10].find((m) => m * p >= raw)! * p; const out: number[] = []; for (let k = Math.ceil(from / step); k * step <= to + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12))); return out }
