import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'
import { z } from 'zod'
import { defineBackend, UserError, type Backend, type BackendContext, type BaseContext } from '../shared/backend'
import { tryClaim } from './lock'
import { downloadOptions, updateOptions, type Clip, type DownloadOptions, type SOUNDS } from '../shared/download'
import { formatBytes } from '../shared/format'
import { acceptsUrl, parseWebUrl, type ToolManifest } from '../shared/manifest'
import { formatTime } from '../shared/time'

export const common = (ctx: BaseContext, browser: string | null): string[] => [
  // Settings files and plugins from elsewhere on the PC must not change what Orrery does.
  '--ignore-config', '--no-plugin-dirs', '--color', 'never', '--encoding', 'utf-8',
  '--no-js-runtimes', '--js-runtimes', `deno:${ctx.binaryPath('deno')}`, '--ffmpeg-location', dirname(ctx.binaryPath('ffmpeg')),
  '--cache-dir', join(ctx.userBinDir, '..', 'yt-dlp-cache'), '--no-playlist', '--socket-timeout', '20', '--retries', '5',
  ...(browser ? ['--cookies-from-browser', browser] : [])
]

const LOGIN = 'If you can watch it while signed in, choose your browser under "Use my sign-in" and try again.'
const RULES: readonly (readonly [RegExp, string, string])[] = [
  [/could not (?:copy|find) .*cookie|failed to decrypt|cookies? database|dpapi/i, 'The sign-in could not be read from that browser.', 'Close the browser fully and try again. Chrome and Edge often block this, so Firefox is the most reliable choice.'],
  [/drm/i, 'This video is copy-protected.', 'Orrery does not get around copy protection.'],
  [/private video|video is private|protected (?:tweet|account)|not authorized to view/i, 'This video is private.', LOGIN],
  [/confirm your age|age.?restrict|inappropriate for some users/i, 'This video has an age limit, so the site wants a sign-in.', LOGIN],
  [/IP address is blocked/i, 'The site refuses requests from this connection.', `It may work from another network. ${LOGIN}`],
  [/not a bot|captcha/i, 'The site thinks this request came from a robot.', `Wait a few minutes and try again. ${LOGIN}`],
  [/members.only|join this channel|premium members|requires payment|purchase/i, 'This video is only for paying members.', LOGIN],
  [/no video could be found|there is no video|no media found|no video formats found/i, 'There is no video in this post.', 'Check that the link goes to the post itself. A post that needs a sign-in can also look empty.'],
  [/live stream recording is not available/i, 'This live stream has ended, and no recording was kept.', 'Look for a re-upload on the same channel.'],
  [/premieres? in|live event will begin|will begin in|is upcoming/i, 'This video has not started yet.', 'Try again after it has been shown.'],
  [/not (?:made this video )?available in your country|geo.?restrict|blocked it in your country/i, 'This video is blocked in your country.', 'There is nothing Orrery can change about that.'],
  [/account (?:has been )?(?:terminated|suspended)|has been removed|removed by|no longer available|video is unavailable|video unavailable|does not exist|HTTP Error 404|status 404|suspended account/i, 'This video is not available.', 'It may have been removed, or the link may be incomplete.'],
  [/log ?in|sign ?in|authenticat|registered users/i, 'This post needs a sign-in.', LOGIN],
  [/HTTP Error 429|too many requests|rate.?limit/i, 'The site is asking for a pause.', 'Too many requests came from this connection. Wait a while, then try again.'],
  [/no space left/i, 'The drive is full.', 'Free some space, then try again. The finished part is kept.'],
  [/getaddrinfo|name resolution|timed out|connection (?:reset|refused|aborted)|network is unreachable|failed to resolve|unable to connect/i, 'The site could not be reached.', 'Check your internet connection, then try again. The finished part is kept.'],
  [/unsupported url/i, 'This link is not a video page.', 'Copy the link from the page that shows the video.']
]

/** Turns what yt-dlp reports into something a person can act on. */
export function explainDownload(stderr: string): UserError {
  const lines = stderr.split('\n').filter((l) => l.startsWith('ERROR'))
  const about = lines.join('\n') || stderr
  const rule = RULES.find(([re]) => re.test(about))
  return rule ? new UserError(rule[1], rule[2], about.slice(-4000))
    : new UserError('The download did not work.', 'Sites change often. Update yt-dlp with the button on the right, then try again.', (about || 'No details were given.').slice(-4000))
}

export function checkUrl(tool: ToolManifest, text: string): string {
  const url = parseWebUrl(text)
  if (!url || !acceptsUrl(tool, url)) throw new UserError(`This is not a link ${tool.name} can use.`, `It takes links from ${tool.accepts.urls === 'any' ? 'any site' : tool.accepts.urls?.join(', ')}.`)
  return url.href
}

const maybe = z.number().nullish().catch(null)
const infoLine = z.object({ title: z.string().nullish(), uploader: z.string().nullish(), duration: maybe, thumbnail: z.string().nullish(), live_status: z.string().nullish(), playlist_index: maybe, artist: z.string().nullish(), track: z.string().nullish(), album: z.string().nullish() })
const formatLine = z.array(z.object({ height: maybe, width: maybe, vcodec: z.string().nullish(), acodec: z.string().nullish(), filesize: maybe, filesize_approx: maybe, ext: z.string().nullish() }))
type Format = z.infer<typeof formatLine>[number]

/** Lower is better. The same order the download itself asks for. */
const codecRank = (c: string | null | undefined): number => (!c ? 4 : /^(avc|h264)/.test(c) ? 0 : /^(hev|hvc|h265)/.test(c) ? 1 : /^vp/.test(c) ? 2 : 3)

export function heightsOf(formats: Format[]): Clip['heights'] {
  const bytes = (f: Format): number | null => f.filesize ?? f.filesize_approx ?? null
  const sound = Math.max(0, ...formats.filter((f) => f.vcodec === 'none' && f.acodec !== 'none' && f.ext === 'm4a').map((f) => bytes(f) ?? 0))
  const best = new Map<number, Format>()
  for (const f of formats) {
    if (!f.height || !f.width || f.vcodec === 'none' || f.ext === 'mhtml') continue
    // A tall phone video of 1080 by 1920 is still "1080p".
    const res = Math.min(f.height, f.width)
    const old = best.get(res)
    const better = !old || (bytes(f) !== null) > (bytes(old) !== null) || ((bytes(f) !== null) === (bytes(old) !== null) && codecRank(f.vcodec) < codecRank(old.vcodec))
    if (better) best.set(res, f)
  }
  return [...best].sort((a, b) => b[0] - a[0]).map(([res, f]) => {
    const size = bytes(f)
    return { res, size: size === null ? null : size + (f.acodec === 'none' ? sound : 0) }
  })
}

export async function savePicture(ctx: BaseContext, address: string | null | undefined, width = 960): Promise<string | null> {
  if (!address || !/^https:\/\//.test(address)) return null
  try {
    const r = await fetch(address, { signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(8000)]) })
    const data = Buffer.from(await r.arrayBuffer())
    if (!r.ok || data.length > 12_000_000) return null
    const to = join(ctx.tempDir, `cover-${randomUUID()}.jpg`)
    // Redrawn, so the interface only ever shows a picture made here.
    await sharp(data).resize({ width, withoutEnlargement: true }).jpeg({ quality: 86 }).toFile(to)
    return to
  } catch {
    return null // A missing cover is no reason to refuse the video.
  }
}

export const tail = (line: string, tag: string): unknown => {
  try { return JSON.parse(line.slice(tag.length)) } catch { return null }
}

export async function moveFile(from: string, to: string, signal: AbortSignal): Promise<void> {
  try {
    await rename(from, to)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    await pipeline(createReadStream(from), createWriteStream(to), { signal })
    await rm(from, { force: true })
  }
}

/** Only one job may work on the same unfinished download. */
export async function claim(dir: string): Promise<() => Promise<void>> {
  const release = await tryClaim(dir)
  if (!release) throw new UserError('This is already being downloaded.', 'Watch its progress in the list, or cancel it first.')
  return release
}

export const videoArgs = (res: number | null): string[] =>
  ['-f', 'bv*+ba/b', '-S', `${res ? `res:${res}` : 'res'},vcodec:h264,acodec:aac,fps`, '--merge-output-format', 'mp4', '--remux-video', 'mp4']

/** Takes the sound a site already has in the wanted format when it can, because every conversion loses a little. */
export const soundArgs = (kind: (typeof SOUNDS)[number]): string[] =>
  ['-f', 'ba/b', '-S', kind === 'm4a' ? 'acodec:aac' : kind === 'opus' ? 'acodec:opus' : 'abr', '-x', '--audio-format', kind, '--audio-quality', '0']

/** Covers come out square, as music players expect. Naming a new format for each kind makes sure every one is redrawn. */
const COVER = ['--embed-thumbnail', '--convert-thumbnails', 'jpg>png/jpg', '--postprocessor-args', `ThumbnailsConvertor+ffmpeg_o:-q:v 2 -vf "crop='min(iw,ih)':'min(iw,ih)',scale='min(1000,iw)':-1"`]

export function tagArgs(tags: DownloadOptions['tags']): string[] {
  if (!tags) return []
  // Percent signs and colons have a meaning here, so the person's own words are escaped.
  // The leading mark keeps a single word from being read as the name of a field.
  const set = (field: string, text: string): string[] => (text.trim() ? ['--parse-metadata', `= ${text.trim().replace(/\\+$/, '').replace(/%/g, '%%').replace(/:/g, '\\:')}:= %(${field})s`] : [])
  return ['--embed-metadata', '--no-embed-chapters', ...set('meta_title', tags.title), ...set('meta_artist', tags.artist), ...set('meta_album', tags.album), ...(tags.cover ? COVER : [])]
}

export interface Fetch { dir: string; url: string; args: string[]; items: number[] | null; browser: string | null; /** What one entry is called while it downloads. */ noun: string; after: string; keepTitle?: boolean }
export interface Fetched { code: number; stderr: string; entries: number; finished: { path: string; title: string; index: number }[] }

/** Runs yt-dlp into a folder that survives a stop, and turns its reports into progress. */
export async function fetchInto(ctx: BackendContext<unknown>, o: Fetch): Promise<Fetched> {
  const finished: { path: string; title: string; index: number }[] = []
  let entries = o.items?.length ?? 1
  let ended = 0
  let now = { title: '', index: 1, ids: ['?'], sizes: [] as (number | null)[] }
  let samples: { at: number; bytes: number }[] = []
  const parts = new Map<string, { done: number; total: number | null }>()
  const onLine = (line: string, stream: 'out' | 'err'): void => {
    if (stream !== 'out') return
    if (line.startsWith('@NEXT ')) {
      const n = z.object({ title: z.coerce.string(), index: z.coerce.number().catch(1), count: z.coerce.number().catch(1), id: z.coerce.string(), sizes: z.array(z.number().nullable()).nullish().catch(null), rough: z.array(z.number().nullable()).nullish().catch(null) }).safeParse(tail(line, '@NEXT '))
      if (!n.success) return
      const ids = n.data.id.split('+')
      now = { title: n.data.title, index: n.data.index, ids, sizes: ids.map((_, i) => n.data.sizes?.[i] ?? n.data.rough?.[i] ?? null) }
      parts.clear()
      samples = []
      if (!o.items) entries = Math.max(1, n.data.count)
      if (!o.keepTitle && !ended) ctx.title(n.data.title)
    } else if (line.startsWith('@DL ')) {
      const p = z.object({ id: z.coerce.string(), done: maybe, total: maybe, guess: maybe }).safeParse(tail(line, '@DL '))
      if (!p.success) return
      const { id, done, total, guess } = p.data
      parts.set(id, { done: done ?? 0, total: total ?? guess ?? null })
      const known = now.sizes.every((s) => s !== null)
      const whole = now.sizes.reduce<number>((n, s) => n + (s ?? 0), 0)
      // Weigh sound and picture by size when both are known. Otherwise each counts the same.
      const share = now.ids.reduce((n, part, i) => {
        const at = parts.get(part)
        const f = at?.total ? Math.min(1, at.done / at.total) : 0
        return n + f * (known && whole ? now.sizes[i]! / whole : 1 / now.ids.length)
      }, 0)
      const has = [...parts.values()].reduce((n, x) => n + x.done, 0)
      const of = known && whole ? whole : now.ids.length === 1 ? (total ?? guess ?? null) : null
      // yt-dlp reports the speed of single pieces, which jumps about. This is the average over the last few seconds.
      const at = Date.now()
      samples = [...samples.filter((s) => at - s.at < 8000), { at, bytes: has }]
      const span = (at - samples[0]!.at) / 1000
      const speed = span >= 1 ? (has - samples[0]!.bytes) / span : 0
      const eta = of && speed > 0 ? Math.max(0, of - has) / speed : 0
      ctx.progress(total || guess ? (ended + share) / entries : null, [
        entries > 1 && `${o.noun} ${Math.min(entries, ended + 1)} of ${entries}`, of ? `${formatBytes(has)} of ${formatBytes(Math.max(of, has))}` : formatBytes(has), speed > 0 && `${formatBytes(speed)}/s`, eta >= 1 && `${formatTime(eta, 0)} left`
      ].filter(Boolean).join(', '))
    } else if (line.startsWith('@AFTER ')) {
      ctx.progress((ended + 0.99) / entries, o.after)
    } else if (line.startsWith('@END')) {
      ended++
    } else if (line.startsWith('@FILE ')) {
      const path = tail(line, '@FILE ')
      if (typeof path === 'string') finished.push({ path, title: now.title, index: now.index })
    }
  }
  const r = await ctx.spawn('yt-dlp', [
    ...common(ctx, o.browser), ...o.args, '--newline', '--progress', '--progress-delta', '0.2', '--no-mtime', '--concurrent-fragments', '4', '--fragment-retries', '10', '--match-filters', '!is_live',
    ...(o.items ? ['--playlist-items', o.items.join(',')] : []),
    '--print', 'before_dl:@NEXT {"title":%(title)j,"index":%(playlist_index|1)j,"count":%(n_entries|1)j,"id":%(format_id)j,"sizes":%(requested_formats.:.filesize|null)j,"rough":%(requested_formats.:.filesize_approx|null)j}',
    '--print', 'after_video:@END',
    '--print', 'after_move:@FILE %(filepath)j',
    '--progress-template', 'download:@DL {"id":%(info.format_id)j,"done":%(progress.downloaded_bytes|null)j,"total":%(progress.total_bytes|null)j,"guess":%(progress.total_bytes_estimate|null)j}',
    '--progress-template', 'postprocess:@AFTER %(progress.postprocessor)s',
    '-P', o.dir, '-o', '%(playlist_index|1)s.%(ext)s', '--', o.url
  ], { onLine })
  return { code: r.code, stderr: r.stderr, entries, finished }
}

async function download(ctx: BackendContext<unknown>, tool: ToolManifest, o: DownloadOptions): Promise<void> {
  const url = checkUrl(tool, o.url)
  const key = createHash('sha256').update(JSON.stringify([url, o.kind, o.res, o.items, o.tags])).digest('hex').slice(0, 24)
  const dir = join(ctx.resumeDir, key)
  const release = await claim(dir)
  try {
    ctx.progress(null, 'Looking up the video')
    const { code, stderr, entries, finished } = await fetchInto(ctx, {
      dir, url, items: o.items, browser: o.browser, noun: 'Video', after: o.kind === 'video' ? 'Joining picture and sound' : 'Preparing the sound file',
      args: o.kind === 'video' ? videoArgs(o.res) : [...soundArgs(o.kind), ...tagArgs(o.tags)]
    })
    for (const f of finished) {
      const name = finished.length > 1 || entries > 1 ? `${f.title} (${f.index})` : f.title
      await ctx.output({ name, ext: extname(f.path).slice(1) }, (temp) => moveFile(f.path, temp, ctx.signal))
    }
    if (code !== 0) throw explainDownload(stderr)
    if (!finished.length) throw new UserError('This is a live stream.', 'Wait until it has ended, then download the recording.', stderr)
    await release()
    await rm(dir, { recursive: true, force: true })
  } finally {
    await release()
  }
}

const RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases'

/** Fetches the newest official yt-dlp, checks it, and only then puts it in place. */
export async function update(ctx: BackendContext<unknown>): Promise<{ version: string; changed: boolean }> {
  ctx.title('Update yt-dlp')
  ctx.progress(null, 'Asking GitHub for the newest version')
  const reach = async (url: string, init: RequestInit = {}): Promise<Response> => {
    try {
      return await fetch(url, { ...init, signal: ctx.signal })
    } catch (e) {
      if (ctx.signal.aborted) throw e
      throw new UserError('GitHub could not be reached.', 'Check your internet connection, then try again. The version you have still works as before.', String(e))
    }
  }
  const latest = /\/tag\/([\d.]+)$/.exec((await reach(`${RELEASES}/latest`, { redirect: 'manual' })).headers.get('location') ?? '')?.[1]
  if (!latest) throw new UserError('The newest version could not be found.', 'Try again later. The version you have still works as before.')
  const current = (await ctx.spawn('yt-dlp', ['--version'])).stdout.trim()
  if (current >= latest) return { version: current, changed: false }

  const base = `${RELEASES}/download/${latest}`
  const sums = await (await reach(`${base}/SHA2-256SUMS`)).text()
  const expected = /^([0-9a-f]{64}) [ *]yt-dlp\.exe$/m.exec(sums)?.[1]
  const r = await reach(`${base}/yt-dlp.exe`)
  if (!expected || !r.ok || !r.body) throw new UserError('The update could not be downloaded.', 'Try again later. The version you have still works as before.', `HTTP ${r.status}`)
  const size = Number(r.headers.get('content-length')) || null
  const chunks: Uint8Array[] = []
  const hash = createHash('sha256')
  let got = 0
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    ctx.signal.throwIfAborted()
    chunks.push(chunk)
    hash.update(chunk)
    got += chunk.length
    ctx.progress(size && got / size, `Downloading ${latest}, ${formatBytes(got)}`)
  }
  if (hash.digest('hex') !== expected) throw new UserError('The update did not match its published checksum, so it was not installed.', 'Try again later. The version you have still works as before.')

  const dir = join(ctx.userBinDir, 'yt-dlp')
  await mkdir(dir, { recursive: true })
  for (const old of await readdir(dir)) if (old.startsWith('old-')) await rm(join(dir, old), { force: true }).catch(() => {})
  const target = join(dir, 'yt-dlp.exe')
  const fresh = join(dir, `new-${randomUUID()}.exe`)
  await writeFile(fresh, Buffer.concat(chunks))
  // A running program cannot be replaced on Windows, but it can be renamed.
  if (await stat(target).then(() => true, () => false)) await rename(target, join(dir, `old-${randomUUID()}.exe`))
  await rename(fresh, target)
  const versions = join(ctx.userBinDir, 'versions.json')
  await writeFile(versions, JSON.stringify({ 'yt-dlp': latest }))
  return { version: latest, changed: true }
}

/** Posts with several videos stay well below this. Longer lists belong in the playlist tool. */
export const MOST_CLIPS = 20
const lookInput = z.object({ url: z.string().max(4000), browser: downloadOptions.shape.browser })

export const makeDownloader = (tool: ToolManifest): Backend =>
  defineBackend({
    options: z.union([updateOptions, downloadOptions]),
    run: async (ctx) => ('update' in ctx.options ? update(ctx) : void (await download(ctx, tool, ctx.options))),
    queries: {
      version: async (ctx) => ({ data: (await ctx.spawn('yt-dlp', ['--version'])).stdout.trim() }),
      async look(ctx, input) {
        const { url, browser } = lookInput.parse(input)
        const r = await ctx.spawn('yt-dlp', [
          // A link to a whole list would otherwise look up every video in it.
          ...common(ctx, browser), '--no-warnings', '--playlist-items', `1:${MOST_CLIPS}`, '--print', '@I %(.{title,uploader,duration,thumbnail,live_status,playlist_index,artist,track,album})j', '--print', '@F %(formats.:.{height,width,vcodec,acodec,filesize,filesize_approx,ext})j', '--', checkUrl(tool, url)
        ])
        const lines = r.stdout.split(/\r?\n/)
        const clips: (Omit<Clip, 'picture'> & { cover: string | null | undefined })[] = []
        for (const line of lines) {
          if (line.startsWith('@I ')) {
            const i = infoLine.parse(tail(line, '@I '))
            clips.push({ index: i.playlist_index ?? clips.length + 1, title: i.title ?? 'Untitled', track: /^original (sound|audio)/i.test(i.track ?? '') ? '' : (i.track ?? ''), uploader: i.uploader ?? '', artist: i.artist ?? (i.uploader ?? '').replace(/ - Topic$/, ''), album: i.album ?? '', duration: i.duration ?? null, live: i.live_status === 'is_live', heights: [], cover: i.thumbnail })
          } else if (line.startsWith('@F ')) {
            const f = formatLine.safeParse(tail(line, '@F '))
            if (f.success && clips.length) clips.at(-1)!.heights = heightsOf(f.data)
          }
        }
        if (!clips.length) throw explainDownload(r.stderr)
        const covers = await Promise.all(clips.slice(0, 12).map((c) => savePicture(ctx, c.cover)))
        const files = covers.filter((c) => c !== null)
        return { files, data: clips.map(({ index, title, uploader, track, artist, album, duration, live, heights }, i): Clip => ({ index, title, uploader, track, artist, album, duration, live, heights, picture: covers[i] ? files.indexOf(covers[i]) : null })) }
      }
    }
  })
