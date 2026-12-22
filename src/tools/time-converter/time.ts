/** How far a zone is ahead of UTC at one moment, in milliseconds. */
export function offsetAt(zone: string, at: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]))
  const year = p['era'] === 'BC' ? 1 - Number(p['year']) : Number(p['year'])
  const d = new Date(0)
  d.setUTCFullYear(year, Number(p['month']) - 1, Number(p['day']))
  d.setUTCHours(Number(p['hour']), Number(p['minute']), Number(p['second']), 0)
  return d.getTime() - Math.floor(at / 1000) * 1000
}
/** The moment when clocks in a zone show this. In the hour that is skipped in spring, the time moves forward, as clocks do. */
export function momentOf(zone: string, wall: string): { at: number; twice: boolean; skipped: boolean } | null {
  const m = /^(-?\d{1,6})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(wall.trim())
  if (!m) return null
  const d = new Date(0)
  d.setUTCFullYear(+m[1]!, +m[2]! - 1, +m[3]!)
  d.setUTCHours(+m[4]!, +m[5]!, +(m[6] ?? 0), Number((m[7] ?? '0').padEnd(3, '0')))
  if (d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]! || +m[4]! > 23 || +m[5]! > 59) return null
  const want = d.getTime()
  // The offset can only be one of those in force a day before and a day after.
  const tries = [...new Set([offsetAt(zone, want - 86_400_000), offsetAt(zone, want + 86_400_000)])].map((o) => want - o)
  const good = tries.filter((t) => t + offsetAt(zone, t) === want).sort((a, b) => a - b)
  if (good.length) return { at: good[0]!, twice: good.length > 1, skipped: false }
  return { at: Math.max(...tries), twice: false, skipped: true }
}
/** Names in use today for zones the system still lists under old ones. */
const RENAMED: Record<string, string> = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Rangoon': 'Asia/Yangon', 'America/Godthab': 'America/Nuuk', 'Atlantic/Faeroe': 'Atlantic/Faroe', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'Pacific/Truk': 'Pacific/Chuuk', 'Pacific/Ponape': 'Pacific/Pohnpei' }
/** Large cities that have no zone named after them. */
const CITIES: Record<string, string> = { Beijing: 'Asia/Shanghai', Mumbai: 'Asia/Kolkata', Delhi: 'Asia/Kolkata', 'New Delhi': 'Asia/Kolkata', Bangalore: 'Asia/Kolkata', Osaka: 'Asia/Tokyo', Kyoto: 'Asia/Tokyo', 'San Francisco': 'America/Los_Angeles', Seattle: 'America/Los_Angeles', 'Las Vegas': 'America/Los_Angeles', Boston: 'America/New_York', Miami: 'America/New_York', Washington: 'America/New_York', Atlanta: 'America/New_York', Houston: 'America/Chicago', Dallas: 'America/Chicago', Austin: 'America/Chicago', Montreal: 'America/Toronto', 'Rio de Janeiro': 'America/Sao_Paulo', Munich: 'Europe/Berlin', Frankfurt: 'Europe/Berlin', Hamburg: 'Europe/Berlin', Milan: 'Europe/Rome', Barcelona: 'Europe/Madrid', Geneva: 'Europe/Zurich', Rotterdam: 'Europe/Amsterdam', Edinburgh: 'Europe/London', Manchester: 'Europe/London', 'Abu Dhabi': 'Asia/Dubai', Hanoi: 'Asia/Ho_Chi_Minh', 'Cape Town': 'Africa/Johannesburg', Canberra: 'Australia/Sydney', Wellington: 'Pacific/Auckland', GMT: 'UTC' }
export const zoneNames = (): string[] => [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone').map((z) => RENAMED[z] ?? z)])].sort()
export const placeName = (zone: string): string => zone.split('/').at(-1)!.replace(/_/g, ' ')
/** The zone for a typed place, once enough of it is there to be sure. */
export function zoneFor(text: string, zones: string[]): string | null {
  const t = text.trim().toLowerCase()
  const city = Object.keys(CITIES).find((c) => c.toLowerCase() === t)
  return zones.find((z) => z.toLowerCase() === t || placeName(z).toLowerCase() === t) ?? (city ? CITIES[city]! : null)
}
export const offsetText = (ms: number): string => { const m = Math.round(Math.abs(ms) / 60_000); return `UTC${ms < 0 ? '−' : '+'}${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''}` }

export interface Understood { at: number; as: string }
/** Reads a timestamp or a written date. Numbers are told apart by their size. */
export function understand(text: string, zone: string): Understood | null {
  const t = text.trim()
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t)
    const size = Math.abs(n)
    // Seconds until the year 5138, then milliseconds, microseconds and nanoseconds.
    const [k, as] = size < 1e11 ? [1000, 'seconds since 1970'] : size < 1e14 ? [1, 'milliseconds since 1970'] : size < 1e17 ? [1e-3, 'microseconds since 1970'] : [1e-6, 'nanoseconds since 1970']
    return ok(n * k, as)
  }
  const wall = momentOf(zone, /^\d{4}-\d\d-\d\d$/.test(t) ? `${t} 00:00` : t)
  if (wall) return ok(wall.at, 'a date and time on your clock')
  // Without this, 30 February would quietly become 2 March.
  const day = /^(\d{4}-\d\d-\d\d)/.exec(t)
  if (day && !momentOf('UTC', `${day[1]} 00:00`)) return null
  if (/[a-z]{3}|\d[-/]\d/i.test(t) && /\d/.test(t)) { const p = Date.parse(t); if (!Number.isNaN(p)) return ok(p, /(?:z|gmt|utc|[+-]\d\d:?\d\d)\)?$/i.test(t) ? 'a date with its own time zone' : 'a date and time on your clock') }
  return null
}
const ok = (at: number, as: string): Understood | null => (Math.abs(at) <= 8.64e15 ? { at: Math.round(at), as } : null)

export function ago(at: number, now: number): string {
  const s = (at - now) / 1000
  const f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  for (const [unit, n] of [['year', 31_557_600], ['month', 2_629_800], ['day', 86_400], ['hour', 3600], ['minute', 60]] as const) if (Math.abs(s) >= n) return f.format(Math.trunc(s / n), unit)
  return f.format(Math.trunc(s), 'second')
}
/** ISO 8601 week, which can belong to the year before or after. */
export function week(at: number, zone: string): { year: number; week: number } {
  const d = new Date(at + offsetAt(zone, at))
  d.setUTCHours(0, 0, 0, 0)
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  return { year: d.getUTCFullYear(), week: Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7) }
}
