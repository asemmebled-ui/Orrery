/** 75.5 becomes "1:15.500", and 3725 becomes "1:02:05.000". */
export function formatTime(seconds: number, decimals = 3): string {
  const unit = 10 ** decimals
  const total = Math.max(0, Math.round(seconds * unit))
  const whole = Math.floor(total / unit)
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = String(whole % 60).padStart(2, '0')
  const rest = decimals ? `.${String(total % unit).padStart(decimals, '0')}` : ''
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}${rest}` : `${m}:${s}${rest}`
}

/** Reads "90", "1:30", "1:02:05.5". Null when it is not a time. */
export function parseTime(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^(?:(?:\d+:)?\d{1,2}:)?\d+(?:\.\d+)?$/.test(t)) return null
  const parts = t.split(':').map(Number)
  if (parts.length > 1 && parts.slice(1).some((p) => p >= 60)) return null
  return parts.reduce((total, p) => total * 60 + p, 0)
}
