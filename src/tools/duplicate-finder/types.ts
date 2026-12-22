export interface Copy { path: string; at: number }
export interface Group { hash: string; size: number; files: Copy[] }
export interface Findings { groups: Group[]; looked: number; away: number; closed: number; /** Groups beyond what is shown. */ more: number }
export type Keep = 'newest' | 'oldest' | 'shortest'
/** The one copy that stays. */
export function keeper(g: Group, keep: Keep): string {
  const by = (a: Copy, b: Copy): number => (keep === 'newest' ? b.at - a.at : keep === 'oldest' ? a.at - b.at : a.path.length - b.path.length) || a.path.localeCompare(b.path)
  return [...g.files].sort(by)[0]!.path
}
