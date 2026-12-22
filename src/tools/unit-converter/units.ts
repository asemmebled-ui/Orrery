export interface Unit { id: string; name: string; sign: string; /** How many base units one of these is. */ k: number; /** Added after multiplying, for temperatures. */ plus?: number; also?: string }
export interface Kind { id: string; name: string; units: Unit[]; first: [string, string] }
const u = (id: string, name: string, sign: string, k: number, also = '', plus = 0): Unit => ({ id, name, sign, k, also, plus })
const EV = 1.602176634e-19
const C = 299792458
const IN = 0.0254
const LB = 0.45359237
const AU = 149597870700
const PC = (648000 / Math.PI) * AU
const YEAR = 31557600
const G0 = 9.80665

export const KINDS: Kind[] = [
  { id: 'length', name: 'Length', first: ['mi', 'km'], units: [
    u('fm', 'Femtometre', 'fm', 1e-15), u('ang', 'Ångström', 'Å', 1e-10, 'angstrom'), u('nm', 'Nanometre', 'nm', 1e-9), u('um', 'Micrometre', 'µm', 1e-6, 'micron um'), u('mm', 'Millimetre', 'mm', 1e-3), u('cm', 'Centimetre', 'cm', 0.01), u('m', 'Metre', 'm', 1, 'meter'), u('km', 'Kilometre', 'km', 1000, 'kilometer'),
    u('in', 'Inch', 'in', IN, 'inches "'), u('ft', 'Foot', 'ft', 12 * IN, "feet '"), u('yd', 'Yard', 'yd', 36 * IN), u('mi', 'Mile', 'mi', 63360 * IN), u('nmi', 'Nautical mile', 'nmi', 1852), u('rearth', 'Earth radius', 'R⊕', 6371000), u('rsun', 'Sun radius', 'R☉', 6.957e8), u('ld', 'Distance to the Moon', 'LD', 384400000, 'lunar'), u('au', 'Astronomical unit', 'au', AU), u('ls', 'Light second', 'ls', C), u('ly', 'Light year', 'ly', C * YEAR), u('pc', 'Parsec', 'pc', PC), u('kpc', 'Kiloparsec', 'kpc', 1e3 * PC), u('mpc', 'Megaparsec', 'Mpc', 1e6 * PC), u('lp', 'Planck length', 'ℓP', 1.616255e-35)] },
  { id: 'mass', name: 'Mass', first: ['lb', 'kg'], units: [
    u('dalton', 'Dalton', 'Da', 1.66053906892e-27, 'atomic mass u'), u('me', 'Electron mass', 'mₑ', 9.1093837139e-31), u('evc', 'Electronvolt over c²', 'eV/c²', EV / C ** 2), u('mevc', 'Megaelectronvolt over c²', 'MeV/c²', 1e6 * EV / C ** 2), u('ug', 'Microgram', 'µg', 1e-9, 'ug'), u('mg', 'Milligram', 'mg', 1e-6), u('g', 'Gram', 'g', 1e-3), u('kg', 'Kilogram', 'kg', 1), u('t', 'Tonne', 't', 1000, 'metric ton'),
    u('oz', 'Ounce', 'oz', LB / 16), u('lb', 'Pound', 'lb', LB, 'lbs'), u('st', 'Stone', 'st', 14 * LB), u('uston', 'US ton', 'short ton', 2000 * LB), u('ct', 'Carat', 'ct', 2e-4), u('mearth', 'Earth mass', 'M⊕', 5.972168e24), u('mjup', 'Jupiter mass', 'MJ', 1.898125e27), u('msun', 'Sun mass', 'M☉', 1.988416e30, 'solar')] },
  { id: 'temperature', name: 'Temperature', first: ['f', 'c'], units: [u('c', 'Celsius', '°C', 1, 'centigrade', 273.15), u('f', 'Fahrenheit', '°F', 5 / 9, '', 459.67 * 5 / 9), u('k', 'Kelvin', 'K', 1), u('ra', 'Rankine', '°R', 5 / 9), u('evk', 'Electronvolt', 'eV', EV / 1.380649e-23)] },
  { id: 'time', name: 'Time', first: ['h', 'min'], units: [u('ns', 'Nanosecond', 'ns', 1e-9), u('us', 'Microsecond', 'µs', 1e-6), u('ms', 'Millisecond', 'ms', 1e-3), u('s', 'Second', 's', 1), u('min', 'Minute', 'min', 60), u('h', 'Hour', 'h', 3600), u('d', 'Day', 'd', 86400), u('wk', 'Week', 'wk', 604800), u('mo', 'Month, on average', 'mo', YEAR / 12), u('yr', 'Year, Julian', 'yr', YEAR), u('dec', 'Decade', 'decade', 10 * YEAR), u('cen', 'Century', 'century', 100 * YEAR), u('sid', 'Sidereal day', 'sid. day', 86164.0905), u('gyr', 'Billion years', 'Gyr', 1e9 * YEAR), u('tp', 'Planck time', 'tP', 5.391247e-44)] },
  { id: 'speed', name: 'Speed', first: ['mph', 'kmh'], units: [u('mps', 'Metres a second', 'm/s', 1), u('kmh', 'Kilometres an hour', 'km/h', 1 / 3.6, 'kph kmh'), u('mph', 'Miles an hour', 'mph', 0.44704), u('kn', 'Knot', 'kn', 1852 / 3600), u('fps', 'Feet a second', 'ft/s', 0.3048), u('kms', 'Kilometres a second', 'km/s', 1000), u('mach', 'Mach, at sea level', 'Ma', 340.294), u('c', 'Speed of light', 'c', C)] },
  { id: 'area', name: 'Area', first: ['ft2', 'm2'], units: [u('mm2', 'Square millimetre', 'mm²', 1e-6), u('cm2', 'Square centimetre', 'cm²', 1e-4), u('m2', 'Square metre', 'm²', 1), u('ha', 'Hectare', 'ha', 1e4), u('km2', 'Square kilometre', 'km²', 1e6), u('in2', 'Square inch', 'in²', IN ** 2), u('ft2', 'Square foot', 'ft²', 0.3048 ** 2), u('yd2', 'Square yard', 'yd²', 0.9144 ** 2), u('ac', 'Acre', 'ac', 4046.8564224), u('mi2', 'Square mile', 'mi²', 1609.344 ** 2), u('barn', 'Barn', 'b', 1e-28), u('tatami', 'Tatami mat', '畳', 1.62)] },
  { id: 'volume', name: 'Volume', first: ['gal', 'l'], units: [u('ml', 'Millilitre', 'ml', 1e-6, 'cc cm3'), u('cl', 'Centilitre', 'cl', 1e-5), u('l', 'Litre', 'l', 1e-3, 'liter'), u('m3', 'Cubic metre', 'm³', 1), u('tsp', 'Teaspoon, US', 'tsp', 4.92892159375e-6), u('tbsp', 'Tablespoon, US', 'tbsp', 1.478676478125e-5), u('floz', 'Fluid ounce, US', 'fl oz', 2.95735295625e-5), u('cup', 'Cup, US', 'cup', 2.365882365e-4), u('pt', 'Pint, US', 'pt', 4.73176473e-4), u('gal', 'Gallon, US', 'gal', 3.785411784e-3), u('ukpt', 'Pint, UK', 'UK pt', 5.6826125e-4), u('ukgal', 'Gallon, UK', 'UK gal', 4.54609e-3), u('in3', 'Cubic inch', 'in³', IN ** 3), u('ft3', 'Cubic foot', 'ft³', 0.3048 ** 3)] },
  { id: 'energy', name: 'Energy', first: ['kcal', 'kj'], units: [u('ev', 'Electronvolt', 'eV', EV), u('kev', 'Kiloelectronvolt', 'keV', 1e3 * EV), u('mev', 'Megaelectronvolt', 'MeV', 1e6 * EV), u('gev', 'Gigaelectronvolt', 'GeV', 1e9 * EV), u('tev', 'Teraelectronvolt', 'TeV', 1e12 * EV), u('ry', 'Rydberg', 'Ry', 13.605693122990 * EV), u('ha', 'Hartree', 'Ha', 27.211386245981 * EV), u('erg', 'Erg', 'erg', 1e-7), u('j', 'Joule', 'J', 1), u('kj', 'Kilojoule', 'kJ', 1e3), u('cal', 'Calorie', 'cal', 4.184), u('kcal', 'Kilocalorie, as on food', 'kcal', 4184, 'food calorie'), u('wh', 'Watt hour', 'Wh', 3600), u('kwh', 'Kilowatt hour', 'kWh', 3.6e6), u('btu', 'British thermal unit', 'BTU', 1055.05585262), u('tnt', 'Ton of TNT', 't TNT', 4.184e9), u('kg', 'Kilogram of matter, E = mc²', 'kg c²', C ** 2), u('foe', 'Supernova', 'foe', 1e44)] },
  { id: 'power', name: 'Power', first: ['hp', 'kw'], units: [u('mw', 'Milliwatt', 'mW', 1e-3), u('w', 'Watt', 'W', 1), u('kw', 'Kilowatt', 'kW', 1e3), u('mgw', 'Megawatt', 'MW', 1e6), u('gw', 'Gigawatt', 'GW', 1e9), u('hp', 'Horsepower', 'hp', 745.6998715822702), u('ps', 'Metric horsepower', 'PS', 735.49875), u('lsun', 'Light of the Sun', 'L☉', 3.828e26, 'solar luminosity')] },
  { id: 'pressure', name: 'Pressure', first: ['psi', 'bar'], units: [u('pa', 'Pascal', 'Pa', 1), u('hpa', 'Hectopascal', 'hPa', 100, 'millibar mbar'), u('kpa', 'Kilopascal', 'kPa', 1e3), u('bar', 'Bar', 'bar', 1e5), u('atm', 'Atmosphere', 'atm', 101325), u('psi', 'Pounds per square inch', 'psi', (LB * G0) / IN ** 2), u('mmhg', 'Millimetre of mercury', 'mmHg', 133.322387415), u('torr', 'Torr', 'Torr', 101325 / 760)] },
  { id: 'force', name: 'Force', first: ['lbf', 'n'], units: [u('n', 'Newton', 'N', 1), u('kn', 'Kilonewton', 'kN', 1e3), u('dyn', 'Dyne', 'dyn', 1e-5), u('kgf', 'Kilogram-force', 'kgf', G0), u('lbf', 'Pound-force', 'lbf', LB * G0)] },
  { id: 'angle', name: 'Angle', first: ['deg', 'rad'], units: [u('deg', 'Degree', '°', Math.PI / 180), u('rad', 'Radian', 'rad', 1), u('grad', 'Gradian', 'gon', Math.PI / 200), u('rev', 'Full turn', 'turn', 2 * Math.PI), u('arcmin', 'Arcminute', '′', Math.PI / 10800), u('arcsec', 'Arcsecond', '″', Math.PI / 648000), u('mas', 'Milliarcsecond', 'mas', Math.PI / 648000000), u('hra', 'Hour of right ascension', 'h', Math.PI / 12)] },
  { id: 'frequency', name: 'Frequency', first: ['rpm', 'hz'], units: [u('hz', 'Hertz', 'Hz', 1), u('khz', 'Kilohertz', 'kHz', 1e3), u('mhz', 'Megahertz', 'MHz', 1e6), u('ghz', 'Gigahertz', 'GHz', 1e9), u('thz', 'Terahertz', 'THz', 1e12), u('rpm', 'Turns a minute', 'rpm', 1 / 60), u('evf', 'Photon energy', 'eV', EV / 6.62607015e-34)] },
  { id: 'data', name: 'Data', first: ['gib', 'gb'], units: [u('bit', 'Bit', 'bit', 0.125), u('b', 'Byte', 'B', 1), u('kb', 'Kilobyte', 'KB', 1e3), u('mb', 'Megabyte', 'MB', 1e6), u('gb', 'Gigabyte', 'GB', 1e9), u('tb', 'Terabyte', 'TB', 1e12), u('kib', 'Kibibyte', 'KiB', 1024), u('mib', 'Mebibyte', 'MiB', 1024 ** 2), u('gib', 'Gibibyte, Windows calls it GB', 'GiB', 1024 ** 3), u('tib', 'Tebibyte, Windows calls it TB', 'TiB', 1024 ** 4), u('mbit', 'Megabit', 'Mbit', 125e3), u('gbit', 'Gigabit', 'Gbit', 125e6)] },
  { id: 'fuel', name: 'Fuel use', first: ['mpg', 'l100'], units: [u('kml', 'Kilometres a litre', 'km/l', 1), u('l100', 'Litres for 100 km', 'l/100 km', 100), u('mpg', 'Miles a gallon, US', 'mpg', 1.609344 / 3.785411784), u('ukmpg', 'Miles a gallon, UK', 'UK mpg', 1.609344 / 4.54609)] },
  { id: 'magnetism', name: 'Magnetic field', first: ['gs', 'tesla'], units: [u('tesla', 'Tesla', 'T', 1), u('mt', 'Millitesla', 'mT', 1e-3), u('ut', 'Microtesla', 'µT', 1e-6), u('nt', 'Nanotesla', 'nT', 1e-9), u('gs', 'Gauss', 'G', 1e-4)] },
  { id: 'radiation', name: 'Radiation', first: ['msv', 'rem'], units: [u('sv', 'Sievert', 'Sv', 1), u('msv', 'Millisievert', 'mSv', 1e-3), u('usv', 'Microsievert', 'µSv', 1e-6), u('rem', 'Rem', 'rem', 0.01), u('banana', 'Banana, roughly', 'bananas', 1e-7)] }
]
export const kindById = (id: string): Kind => KINDS.find((k) => k.id === id)!
/** Litres for 100 km run the other way: less is better, so they divide instead of multiply. */
const upside = (kind: Kind, x: Unit): boolean => kind.id === 'fuel' && x.id === 'l100'
export function convert(kind: Kind, from: string, to: string, n: number): number {
  if (from === to) return n
  const [a, b] = [kind.units.find((x) => x.id === from)!, kind.units.find((x) => x.id === to)!]
  const base = upside(kind, a) ? a.k / n : n * a.k + (a.plus ?? 0)
  return upside(kind, b) ? b.k / base : (base - (b.plus ?? 0)) / b.k
}
export function pretty(n: number): string {
  if (!Number.isFinite(n)) return 'No such value'
  const size = Math.abs(n)
  if (size !== 0 && (size >= 1e12 || size < 1e-4)) return n.toExponential(6).replace(/\.?0+e/, 'e').replace('e+', ' × 10^').replace('e-', ' × 10^−')
  return Number(n.toPrecision(9)).toLocaleString('en-GB', { maximumFractionDigits: 12 })
}
export const readNumber = (t: string): number | null => { const x = t.trim().replace(/[\s_’]/g, '').replace(/−/g, '-').replace(/[×x]10\^?/i, 'e'); const y = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(x) ? x.replace(/,/g, '') : x.replace(',', '.'); return y !== '' && Number.isFinite(Number(y)) && /\d/.test(y) ? Number(y) : null }
/** Understands "5 miles to km", "72f in c" and "3 parsec". */
export function understand(text: string): { kind: Kind; n: number; from: string; to: string | null } | null {
  const m = /^\s*([-−+]?[\d.,_ ]*\d(?:\s*[×x]\s*10\^?[-−]?\d+|e[-+]?\d+)?)\s*(.+?)(?:\s+(?:to|in|into|as|naar|=|->|→)\s+(.+?))?\s*$/i.exec(text)
  const n = m && readNumber(m[1]!)
  if (!m || n === null) return null
  const hits = (t: string, exact: boolean): [Kind, Unit][] => {
    const w = t.trim()
    const low = w.toLowerCase()
    const one = low.replace(/(?<=\w{3})s$/, '')
    return KINDS.flatMap((k) => k.units.filter((x) => (exact ? x.sign === w : x.sign.toLowerCase() === low || x.id === low || [low, one].includes(x.name.toLowerCase()) || [low, one].includes(x.name.toLowerCase().split(/[ ,]/)[0]!) || (x.also ?? '').split(' ').some((a) => a && (a === low || a === one)))).map((x) => [k, x] as [Kind, Unit]))
  }
  const find = (t: string): [Kind, Unit][] => { const e = hits(t, true); return e.length ? e : hits(t, false) }
  const a = find(m[2]!)
  if (!a.length) return null
  if (!m[3]) return { kind: a[0]![0], n, from: a[0]![1].id, to: null }
  const all = hits(m[3], true).concat(hits(m[3], false))
  const pair = a.concat(hits(m[2]!, false)).flatMap(([k, x]) => all.filter(([k2, y]) => k2 === k && y !== x).map(([, y]) => ({ kind: k, n, from: x.id, to: y.id })))[0]
  return pair ?? null
}
