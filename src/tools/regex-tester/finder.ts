export interface Hit { at: number; text: string; groups: (string | null)[]; names: Record<string, string | null> }
export interface Ask { source: string; flags: string; text: string; replace: string | null }
export interface Found { hits: Hit[]; more: boolean; replaced: string | null }
const MOST = 2000

/** Runs in a worker of its own, because a badly shaped pattern can take years and has to be stoppable. */
export function findAll({ source, flags, text, replace }: Ask): Found {
  const all = new RegExp(source, flags.includes('g') ? flags : `${flags}g`)
  const hits: Hit[] = []
  let more = false
  for (const m of text.matchAll(all)) {
    if (hits.length >= MOST) { more = true; break }
    hits.push({ at: m.index, text: m[0], groups: m.slice(1).map((g: string | undefined) => g ?? null), names: Object.fromEntries(Object.entries(m.groups ?? {}).map(([k, v]) => [k, (v as string | undefined) ?? null])) })
    if (!flags.includes('g')) break
  }
  return { hits, more, replaced: replace === null ? null : text.replace(new RegExp(source, flags), replace) }
}
