import { z } from 'zod'
// 7-Zip reads its password as one line, so a line break must never get through.
const password = z.string().max(120).regex(/^[^\r\n]*$/)
export const archiveOptions = z.discriminatedUnion('make', [
  z.object({ make: z.literal('pack'), format: z.enum(['zip', '7z']), level: z.enum(['fast', 'normal', 'small']), password, hideNames: z.boolean(), name: z.string().max(150) }),
  z.object({ make: z.literal('open'), password })
])
export type ArchiveOptions = z.infer<typeof archiveOptions>
/** A limit of the ZIP format itself. */
export const badForZip = (format: string, password: string): boolean => format === 'zip' && /[^\x20-\x7e]/.test(password)
export const isArchive = (name: string): boolean => /\.(zip|7z|rar|tar|gz|tgz|bz2|tbz2?|xz|txz|zst|iso|cab|jar|cbz|cbr)$/i.test(name)

export interface Entry { path: string; size: number; folder: boolean; locked: boolean; at: string; /** Why it will not be unpacked. */ blocked: string | null }
export interface Contents { entries: Entry[]; files: number; size: number; packed: number; locked: boolean; /** Even the list of names needs the password. */ sealed: boolean; more: number }

/** Entries that would land outside the chosen folder, or in a place Windows treats as something other than a file. */
export function whyBlocked(path: string, link: boolean): string | null {
  if (link) return 'A link, which could point anywhere on this PC'
  if (/^[\\/]/.test(path) || /^[a-z]:/i.test(path)) return 'It asks for a place of its own on the disk'
  const parts = path.split(/[\\/]/)
  if (parts.some((p) => /^\.\.[. ]*$/.test(p) || /^\. *\.[. ]*$/.test(p))) return 'It tries to leave the folder'
  if (path.includes(':')) return 'It hides data behind another file'
  if (parts.some((p) => /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(p.trim()))) return 'Windows keeps this name for itself'
  return null
}
export const stemOf = (name: string): string => name.replace(/\.(tar\.)?[a-z0-9]{1,5}$/i, '').replace(/\.part0*1$/i, '') || name
