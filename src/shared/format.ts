export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes
  let i = -1
  do {
    value /= 1000
    i++
  } while (value >= 999.5 && i < units.length - 1)
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Shortens from the middle so the extension stays in view. */
export function shortenName(name: string, max = 42): string {
  const chars = [...name]
  if (chars.length <= max) return name
  const tail = Math.min(14, Math.floor(max / 3))
  return `${chars.slice(0, max - tail - 1).join('')}…${chars.slice(-tail).join('')}`
}
