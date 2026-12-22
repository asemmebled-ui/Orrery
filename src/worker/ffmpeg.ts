import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { UserError, type BaseContext, type QueryAnswer } from '../shared/backend'
import type { VideoInfo } from '../shared/video'

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0)

export const videoError = (detail: string): UserError =>
  new UserError('This video could not be processed.', 'It may be damaged or use an unusual format. Try playing it in VLC to check.', detail.slice(-6000))

export async function probe(ctx: BaseContext, file: string): Promise<VideoInfo> {
  const { size } = await stat(file)
  const r = await ctx.spawn('ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', file])
  const unreadable = (detail: string): UserError => new UserError('This video could not be read.', 'It may be damaged, or its extension may not match what is inside.', detail)
  if (r.code !== 0) throw unreadable(r.stderr)
  const parsed = z.object({
    format: z.object({ duration: z.string().optional() }).loose().default({}),
    streams: z.array(z.object({
      codec_type: z.string().optional(), codec_name: z.string().optional(), width: z.number().optional(), height: z.number().optional(), duration: z.string().optional(),
      avg_frame_rate: z.string().optional(), r_frame_rate: z.string().optional(), sample_aspect_ratio: z.string().optional(), color_transfer: z.string().optional(), disposition: z.record(z.string(), z.number()).optional(),
      side_data_list: z.array(z.object({ rotation: z.number().optional() }).loose()).optional()
    }).loose()).default([])
  }).safeParse(JSON.parse(r.stdout || '{}'))
  if (!parsed.success) throw unreadable(parsed.error.message)
  const { streams, format } = parsed.data
  // Cover art in an audio file also counts as a video stream.
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.['attached_pic'])
  if (!video?.width || !video.height) throw new UserError('There is no video in this file.', 'Choose a file that has a picture as well as sound.')
  const duration = num(format.duration) || num(video.duration)
  if (duration <= 0) throw unreadable('No duration found')
  const rate = (s = ''): number => {
    const [a, b] = s.split('/').map(Number)
    return a && b ? a / b : 0
  }
  const turned = Math.abs(video.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? 0) % 180 === 90
  // Some old formats store pixels that are not square.
  const [sx = 1, sy = 1] = (video.sample_aspect_ratio ?? '').split(':').map(Number)
  const wide = sx > 0 && sy > 0 ? Math.round((video.width * sx) / sy) : video.width
  return {
    duration, size,
    hdr: ['smpte2084', 'arib-std-b67'].includes(video.color_transfer ?? ''),
    width: turned ? video.height : wide,
    height: turned ? wide : video.height,
    fps: rate(video.avg_frame_rate) || rate(video.r_frame_rate) || 30,
    videoCodec: video.codec_name ?? 'unknown',
    audioCodec: streams.find((s) => s.codec_type === 'audio')?.codec_name ?? null
  }
}

/** Runs ffmpeg with progress read from its own machine-readable report. */
export async function encode(ctx: BaseContext, args: string[], seconds: number, onProgress: (fraction: number, speed: string) => void, cwd?: string): Promise<void> {
  let done = 0
  const r = await ctx.spawn('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-progress', 'pipe:1', '-nostats', '-y', ...args], {
    cwd,
    onLine: (line, stream) => {
      if (stream !== 'out') return
      const [key, value = ''] = line.split('=')
      if (key === 'out_time_us' && Number(value) > 0) done = Number(value) / 1e6
      if (key === 'speed') onProgress(Math.min(1, done / seconds), value.trim().replace(/^N\/A$/, ''))
    }
  })
  if (r.code !== 0) throw /No space left/i.test(r.stderr) ? new UserError('The drive is full.', 'Free some space, or choose an output folder on another drive.', r.stderr) : videoError(r.stderr)
}

/** Brings HDR down to ordinary colour. Without this, most players show it grey and flat. */
export const TO_SDR = 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709'

/** Broadcast and camera formats without an index. A plain jump lands between key pictures and shows garbage. */
const NO_INDEX = /\.(ts|m2ts|mts|m2t|mpg|mpeg|vob)$/i
const RUN_UP = 10

/** Arguments that open a file at an exact moment. Files without an index start early and drop the run-up. */
export function openAt(file: string, at: number): string[] {
  if (!NO_INDEX.test(file)) return ['-ss', at.toFixed(6), '-i', file]
  const early = Math.max(0, at - RUN_UP)
  return ['-ss', early.toFixed(6), '-i', file, '-ss', (at - early).toFixed(6)]
}

/**
 * Opens only a part of a file, for commands with more than one input. There, a limit written after a file
 * would belong to the next one, so the exact cut is a filter that goes first in the chain.
 */
export function openPart(file: string, start: number, length: number): { input: string[]; trim: string } {
  const early = NO_INDEX.test(file) ? Math.max(0, start - RUN_UP) : start
  const skip = start - early
  return { input: ['-ss', early.toFixed(6), '-t', (skip + length + 0.5).toFixed(6), '-i', file], trim: `trim=start=${skip.toFixed(6)}:duration=${length.toFixed(6)},setpts=PTS-STARTPTS` }
}

/** A picture that stands on its own: when it is shown, and when it comes in the file. */
export interface Key { at: number; stored: number }

/** Where to open a file so that a straight copy begins on the key picture at `key`. */
export function openAtKey(file: string, key: Key): string[] {
  // Without an index ffmpeg drops everything stored before the start, and a key picture is stored slightly before it is shown.
  const aim = NO_INDEX.test(file) ? key.stored - 0.001 : key.at + 0.001
  return key.at <= 0 || aim <= 0 ? ['-i', file] : openAt(file, aim)
}

/** The last point at or before `at` where a video can be cut without encoding it again. */
export async function keyBefore(ctx: BaseContext, file: string, at: number): Promise<Key> {
  const list = async (from: number, to: number, first: number): Promise<Key[]> => {
    const r = await ctx.spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', `${from > 0 ? (from + first).toFixed(3) : ''}%${(to + first).toFixed(3)}`, '-show_entries', 'packet=pts_time,dts_time,flags', '-of', 'csv=p=0', file])
    return r.stdout.split(/\r?\n/).map((l) => l.split(',')).filter(([shown, , flags]) => flags?.startsWith('K') && Number.isFinite(Number(shown)))
      .map(([shown, stored]) => ({ at: Number(shown) - first, stored: (Number.isFinite(Number(stored)) ? Number(stored) : Number(shown)) - first }))
  }
  const first = num((await ctx.spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=start_time', '-of', 'csv=p=0', file])).stdout.trim())
  // An indexed file jumps to the right key at once. Others need a look at what comes before.
  for (const from of new Set([Math.max(0, at), Math.max(0, at - 15), 0])) {
    const near = (await list(from, at + 0.05, first)).filter((k) => k.at <= at + 0.001).sort((a, b) => b.at - a.at)[0]
    if (near) return { ...near, at: Math.max(0, near.at) }
  }
  return { at: 0, stored: 0 }
}

const pathInput = z.object({ path: z.string() })

export const probeQuery = async (ctx: BaseContext, input: unknown): Promise<QueryAnswer> => ({ data: await probe(ctx, pathInput.parse(input).path) })

/** Evenly spaced frames for a timeline. Each one seeks separately, so long videos are as quick as short ones. */
export async function stripQuery(ctx: BaseContext, input: unknown): Promise<QueryAnswer> {
  const { path, count } = pathInput.extend({ count: z.number().int().min(1).max(40) }).parse(input)
  const { duration } = await probe(ctx, path)
  const id = randomUUID()
  const files: (string | null)[] = Array<string | null>(count).fill(null)
  let next = 0
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < count) {
      const i = next++
      const to = join(ctx.tempDir, `strip-${id}-${i}.jpg`)
      const at = ((i + 0.5) / count) * duration
      const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-nostdin', ...openAt(path, at), '-frames:v', '1', '-vf', 'scale=-2:90', '-q:v', '5', '-update', '1', '-y', to])
      if (r.code === 0 && (await stat(to).then((s) => s.size > 0, () => false))) files[i] = to
    }
  }))
  const good = files.map((f, i) => f ?? files.slice(0, i).findLast(Boolean) ?? files.find(Boolean)).filter((f): f is string => Boolean(f))
  if (!good.length) throw videoError(`No frames in ${basename(path)}`)
  return { files: good }
}

/** One frame, for videos the interface cannot play itself. */
export async function frameQuery(ctx: BaseContext, input: unknown): Promise<QueryAnswer> {
  const { path, at } = pathInput.extend({ at: z.number().min(0) }).parse(input)
  const to = join(ctx.tempDir, `frame-${randomUUID()}.jpg`)
  const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-nostdin', ...openAt(path, at), '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', '-update', '1', '-y', to])
  if (r.code !== 0 || !(await stat(to).then((s) => s.size > 0, () => false))) throw videoError(r.stderr)
  return { files: [to] }
}
