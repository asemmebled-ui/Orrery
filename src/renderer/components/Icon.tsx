import type { Category } from '../../shared/categories'

export function Icon({ path, size = 20 }: { path: string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

/** Interface icons, drawn on the same grid and in the same line as the tool icons. */
export const GLYPH = {
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M15.5 15.5 21 21',
  list: 'M4 6h.5 M8 6h12 M4 12h.5 M8 12h12 M4 18h.5 M8 18h12',
  chart: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M7.5 14.5l4-6 5 2.5 M7.5 14.5h.1 M11.5 8.5h.1 M16.5 11h.1',
  settings: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5.6 5.6l2.2 2.2 M16.2 16.2l2.2 2.2 M5.6 18.4l2.2-2.2 M16.2 7.8l2.2-2.2',
  favourite: 'M12 3.5 14 10l6.5 2-6.5 2-2 6.5-2-6.5L3.5 12 10 10z',
  close: 'M6 6l12 12 M18 6 6 18',
  retry: 'M19 12a7 7 0 1 1-2.5-5.4 M17 3v4h-4',
  folder: 'M3 6h7l2 2h9v11H3z',
  open: 'M10 5H5v14h14v-5 M13 5h6v6 M19 5l-8 8',
  copy: 'M9 9h11v11H9z M15 9V4H4v11h5',
  send: 'M4 12h15 M14 7l5 5-5 5 M4 7v10',
  add: 'M12 5v14 M5 12h14',
  help: 'M9 9a3 3 0 1 1 4.5 2.6C12.5 12.2 12 13 12 14 M12 17.5v.1 M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z',
  theme: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 3v18 M12 7h6.5 M12 12h9 M12 17h6.5'
} as const

/** A category's constellation at icon size. */
export function MiniConstellation({ category, size = 26 }: { category: Category; size?: number }) {
  const xs = category.points.map((p) => p[0])
  const ys = category.points.map((p) => p[1])
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const k = 22 / span
  const at = (i: number): [number, number] => [
    14 + (category.points[i]![0] - (Math.max(...xs) + Math.min(...xs)) / 2) * k,
    14 + (category.points[i]![1] - (Math.max(...ys) + Math.min(...ys)) / 2) * k
  ]
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <path strokeWidth={0.9} d={category.lines.map(([a, b]) => `M${at(a).join(' ')}L${at(b).join(' ')}`).join('')} />
      <path strokeWidth={2.6} d={category.points.map((_, i) => `M${at(i).join(' ')}h.01`).join('')} />
    </svg>
  )
}

export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="5.8" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="19.07" cy="4.93" r="2" fill="currentColor" stroke="none" />
      <circle cx="7.9" cy="16.1" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12 12 19 5" />
    </svg>
  )
}
