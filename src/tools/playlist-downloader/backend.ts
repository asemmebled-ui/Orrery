import { createHash } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError, type BackendContext } from '../../shared/backend'
import { downloadOptions, playlistOptions, updateOptions, type Languages, type Listed, type Listing, type PlaylistOptions } from '../../shared/download'
import { checkUrl, claim, common, explainDownload, fetchInto, moveFile, savePicture, soundArgs, tail, update, videoArgs } from '../../worker/ytdlp'
import tool from './manifest'

/** Longer lists are cut here, and the interface says so. */
export const MOST = 500
const maybe = z.number().nullish().catch(null)
const entry = z.object({
  id: z.coerce.string().catch(''), title: z.string().nullish(), duration: maybe, url: z.string().nullish(), webpage_url: z.string().nullish(), playlist_index: maybe, playlist_title: z.string().nullish(), playlist_count: maybe, live_status: z.string().nullish(),
  thumbnail: z.string().nullish(), thumbnails: z.array(z.object({ url: z.string(), width: maybe }).loose()).nullish().catch(null)
})

/** A YouTube channel's front page lists its tabs. People who paste one want the videos. */
export function listAddress(text: string): string {
  const url = new URL(checkUrl(tool, text))
  if (/(^|\.)youtube\.com$/.test(url.hostname) && /^\/(@[^/]+|(channel|c|user)\/[^/]+)\/?$/.test(url.pathname)) url.pathname = `${url.pathname.replace(/\/$/, '')}/videos`
  return url.href
}

const lookInput = z.object({ url: z.string().max(4000), browser: downloadOptions.shape.browser })
const whole = ['--yes-playlist']

export default defineBackend({
  options: z.union([updateOptions, playlistOptions]),
  run: async (ctx) => ('update' in ctx.options ? update(ctx) : void (await save(ctx, ctx.options))),
  queries: {
    version: async (ctx) => ({ data: (await ctx.spawn('yt-dlp', ['--version'])).stdout.trim() }),
    async list(ctx, input) {
      const { url, browser } = lookInput.parse(input)
      const r = await ctx.spawn('yt-dlp', [
        ...common(ctx, browser), ...whole, '--no-warnings', '--flat-playlist', '--playlist-items', `1:${MOST}`,
        '--print', '@E %(.{id,title,duration,url,webpage_url,playlist_index,playlist_title,playlist_count,live_status,thumbnail,thumbnails})j', '--', listAddress(url)
      ])
      const got = r.stdout.split(/\r?\n/).flatMap((l) => { const e = l.startsWith('@E ') ? entry.safeParse(tail(l, '@E ')) : null; return e?.success ? [e.data] : [] })
      if (!got.length) throw r.code === 0 ? new UserError('This list is empty.', 'Check that the link goes to the list itself, and that it is not private.') : explainDownload(r.stderr)
      const items = got.map((e, i): Listed => {
        const small = (e.thumbnails ?? []).filter((t) => (t.width ?? 0) >= 160).sort((a, b) => a.width! - b.width!)[0]
        return { index: e.playlist_index ?? i + 1, id: e.id === 'undefined' ? '' : e.id, title: e.title ?? 'No title, so it is probably private or removed', duration: e.duration ?? null, cover: small?.url ?? e.thumbnail ?? null, page: e.webpage_url ?? e.url ?? url, live: e.live_status === 'is_live' }
      })
      return { data: { title: got[0]!.playlist_title ?? '', total: Math.max(got.length, got[0]!.playlist_count ?? 0), items } satisfies Listing }
    },
    async covers(ctx, input) {
      const { urls } = z.object({ urls: z.array(z.string().max(4000).nullable()).max(24) }).parse(input)
      const made = await Promise.all(urls.map((u) => savePicture(ctx, u, 240)))
      const files = made.filter((m) => m !== null)
      return { files, data: made.map((m) => (m ? files.indexOf(m) : null)) }
    },
    /** Which subtitles one entry has. A list does not say, so the first chosen entry stands for the rest. */
    async languages(ctx, input) {
      const { url, browser } = lookInput.parse(input)
      const r = await ctx.spawn('yt-dlp', [...common(ctx, browser), '--no-warnings', '--playlist-items', '1', '--print', '@S %(subtitles|null)j', '--print', '@A %(automatic_captions|null)j', '--', checkUrl(tool, url)])
      const read = (tag: string): Languages['written'] => {
        const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith(tag))
        const all = z.record(z.string(), z.array(z.object({ name: z.string().nullish() }).loose())).nullish().catch(null).parse(line ? tail(line, tag) : null) ?? {}
        return Object.entries(all).filter(([code]) => /^[A-Za-z0-9_-]{1,40}$/.test(code) && !/live_chat|danmaku|rechat/.test(code)).map(([code, list]) => ({ code, name: list.find((x) => x.name)?.name ?? code }))
      }
      if (r.code !== 0 && !r.stdout.includes('@S ')) throw explainDownload(r.stderr)
      const auto = read('@A ')
      // YouTube offers a machine translation into every language. Only what was really said, and English, is worth listing.
      const spoken = auto.filter((l) => l.code.endsWith('-orig'))
      return { data: { written: read('@S '), auto: spoken.length ? [...spoken, ...auto.filter((l) => l.code === 'en' && !spoken.some((s) => s.code === 'en-orig'))] : auto.slice(0, 30) } satisfies Languages }
    }
  }
})

async function save(ctx: BackendContext<unknown>, o: PlaylistOptions): Promise<void> {
  const url = listAddress(o.url)
  const { picks } = o
  const dir = join(ctx.resumeDir, createHash('sha256').update(JSON.stringify([url, picks.map((p) => p.index), o.take, o.res, o.subs, o.auto, o.thumbs])).digest('hex').slice(0, 24))
  const release = await claim(dir)
  try {
    ctx.title(picks.length === 1 ? picks[0]!.title : o.list || `${picks.length} items`)
    ctx.progress(null, picks.length > 1 ? 'Looking up the first item' : 'Looking it up')
    const { code, stderr } = await fetchInto(ctx, {
      dir, url, items: picks.map((p) => p.index), browser: o.browser, noun: 'Item', after: o.take === 'video' ? 'Joining picture and sound' : 'Preparing the files', keepTitle: true,
      args: [
        ...whole,
        ...(o.take === 'none' ? ['--skip-download'] : o.take === 'video' ? videoArgs(o.res) : soundArgs(o.take)),
        ...(o.subs ? ['--write-subs', ...(o.auto ? ['--write-auto-subs'] : []), '--sub-langs', o.subs, '--convert-subs', 'srt', '--sleep-subtitles', '1'] : []),
        ...(o.thumbs ? ['--write-thumbnail', '--convert-thumbnails', 'jpg'] : [])
      ]
    })
    // What is really in the folder says more than any report. Each file begins with its place in the list.
    const there = await readdir(dir)
    const media = o.take === 'none' ? [] : o.take === 'video' ? ['.mp4', '.mkv', '.webm'] : [`.${o.take}`]
    const errors = stderr.split('\n').filter((l) => l.startsWith('ERROR'))
    const width = String(Math.max(...picks.map((p) => p.index))).length
    const gone = picks.filter((p) => !there.some((f) => f.startsWith(`${p.index}.`) && !f.endsWith('.part')))
    let folder: string | undefined
    let saved = 0
    for (const p of picks) {
      const mine = there.filter((f) => f.startsWith(`${p.index}.`))
      const find = (ends: string[], plain: boolean): string | undefined => mine.find((f) => ends.includes(extname(f)) && (f.split('.').length === 2) === plain)
      const wanted = [
        ...(media.length ? [[find(media, true), 'The video or sound'] as const] : []),
        ...(o.subs ? [[find(['.srt'], false), 'Subtitles in this language'] as const] : []),
        ...(o.thumbs ? [[find(['.jpg'], true), 'The thumbnail'] as const] : [])
      ]
      const missing = wanted.filter(([f]) => !f)
      if (missing.length) {
        // An error that names this item. Some sites give no names, but errors come in the order of the list.
        const own = (p.id && errors.find((l) => l.includes(` ${p.id}:`))) || (picks.length === 1 ? errors[0] : gone.length === errors.length ? errors[gone.indexOf(p)] : undefined)
        const why = own ? explainDownload(own) : null
        if (picks.length === 1 && missing.length === wanted.length) throw why ?? new UserError(`${missing[0]![1]} could not be found.`, 'Choose another language, or something else to save.', stderr)
        ctx.warn(p.title, why && missing.length === wanted.length ? `${why.message} ${why.hint}` : `Not available: ${missing.map(([, what]) => what.toLowerCase()).join(', ')}.`)
      }
      const name = o.numbered && picks.length > 1 ? `${String(p.index).padStart(width, '0')} ${p.title}` : p.title
      for (const [f] of wanted) {
        if (!f) continue
        ctx.signal.throwIfAborted()
        if (picks.length > 1) folder ??= await ctx.folder(o.list || 'Playlist')
        await ctx.output({ name: f.endsWith('.srt') ? `${name}.${o.subs!.replace(/-orig$/, '')}` : name, ext: extname(f).slice(1), folder }, (temp) => moveFile(join(dir, f), temp, ctx.signal))
        saved++
      }
    }
    if (!saved) throw code !== 0 ? explainDownload(stderr) : new UserError('Nothing could be saved.', 'These items may be live, or have no subtitles in this language.', stderr)
    await release()
    await rm(dir, { recursive: true, force: true })
  } finally {
    await release()
  }
}
