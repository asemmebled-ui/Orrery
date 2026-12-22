import { z } from 'zod'

export const BROWSERS = ['firefox', 'edge', 'chrome', 'brave', 'opera', 'vivaldi'] as const
/** A line of text for a tag. Line breaks would end it early. */
const tag = z.string().max(300).regex(/^[^\r\n]*$/)
export const SOUNDS = ['mp3', 'm4a', 'opus', 'flac'] as const
export const downloadOptions = z.object({
  url: z.url({ protocol: /^https?$/ }).max(4000),
  kind: z.enum(['video', ...SOUNDS]),
  /** Shorter side in pixels, as in "1080p". Null means the best there is. */
  res: z.number().int().positive().nullable(),
  /** Which videos of a post to take. Null means all of them. */
  items: z.array(z.number().int().positive()).min(1).max(100).nullable(),
  /** Read sign-in cookies from this browser. Never stored. */
  browser: z.enum(BROWSERS).nullable(),
  /** For sound files. Empty words keep what the site says. */
  tags: z.object({ cover: z.boolean(), title: tag, artist: tag, album: tag }).nullable().default(null)
})
export type DownloadOptions = z.infer<typeof downloadOptions>
/** What a preset keeps. Never the browser: that is chosen each time. */
export const choiceLook = z.object({ kind: downloadOptions.shape.kind, limit: z.number().int().positive(), cover: z.boolean() })
export const updateOptions = z.object({ update: z.literal(true) })

export const playlistOptions = z.object({
  url: downloadOptions.shape.url,
  picks: z.array(z.object({ index: z.number().int().positive(), id: z.string().max(300), title: z.string().max(500) })).min(1).max(500),
  take: z.enum(['video', ...SOUNDS, 'none']),
  res: z.number().int().positive().nullable(),
  /** A language code from the site, such as "en" or "pt-BR". */
  subs: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).nullable(),
  /** Also take subtitles the site made by machine, when nobody wrote any. */
  auto: z.boolean(),
  thumbs: z.boolean(),
  /** Put the position in front of each name, so files sort in order. */
  numbered: z.boolean(),
  /** Name of the list, used for a folder when several items are chosen. */
  list: z.string().max(300),
  browser: downloadOptions.shape.browser
}).refine((o) => o.take !== 'none' || o.subs !== null || o.thumbs, 'Choose at least one thing to save')
export type PlaylistOptions = z.infer<typeof playlistOptions>
export interface Listed { index: number; id: string; title: string; duration: number | null; cover: string | null; /** Its own page. */ page: string; live: boolean }
export interface Listing { title: string; /** How many there really are, when more than were listed. */ total: number; items: Listed[] }
export interface Languages { written: { code: string; name: string }[]; auto: { code: string; name: string }[] }

export interface Clip {
  index: number
  title: string
  uploader: string
  /** The song's own name, when the site knows it. */
  track: string
  artist: string
  album: string
  duration: number | null
  live: boolean
  /** Position in the answer's files, or null without a picture. */
  picture: number | null
  /** Highest first. The size is an estimate. */
  heights: { res: number; size: number | null }[]
}
