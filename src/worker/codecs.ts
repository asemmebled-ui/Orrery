import { stat } from 'node:fs/promises'
import { z } from 'zod'
import { UserError, type BaseContext, type QueryAnswer } from '../shared/backend'
import type { Codec, Container, Media } from '../shared/media'
import { encode } from './ffmpeg'

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0)
const ratio = (s = ''): number => { const [a, b] = s.split(/[/:]/).map(Number); return a && b ? a / b : 0 }

const streams = z.object({
  format: z.object({ duration: z.string().optional(), tags: z.record(z.string(), z.string()).optional() }).loose().default({}),
  streams: z.array(z.object({
    index: z.number(), codec_type: z.string().optional(), codec_name: z.string().optional(), width: z.number().optional(), height: z.number().optional(), pix_fmt: z.string().optional(), duration: z.string().optional(),
    avg_frame_rate: z.string().optional(), r_frame_rate: z.string().optional(), sample_aspect_ratio: z.string().optional(), color_transfer: z.string().optional(), channels: z.number().optional(), sample_rate: z.string().optional(), bit_rate: z.string().optional(),
    bits_per_raw_sample: z.string().optional(), bits_per_sample: z.number().optional(), tags: z.record(z.string(), z.string()).optional(), disposition: z.record(z.string(), z.number()).optional(), side_data_list: z.array(z.object({ rotation: z.number().optional() }).loose()).optional()
  }).loose()).default([])
})

/** Everything about a file's streams. `need` turns a missing picture or sound into a clear message. */
export async function readMedia(ctx: BaseContext, file: string, need: 'video' | 'sound' | 'any' = 'any'): Promise<Media> {
  const { size } = await stat(file)
  const r = await ctx.spawn('ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', file])
  const unreadable = (detail: string): UserError => new UserError('This file could not be read.', 'It may be damaged, or its extension may not match what is inside.', detail)
  if (r.code !== 0) throw unreadable(r.stderr)
  const got = streams.safeParse(JSON.parse(r.stdout || '{}'))
  if (!got.success) throw unreadable(got.error.message)
  const all = got.data.streams
  const v = all.find((s) => s.codec_type === 'video' && !s.disposition?.['attached_pic'] && s.width && s.height)
  const sounds = all.filter((s) => s.codec_type === 'audio' && s.codec_name)
  if (need === 'video' && !v) throw new UserError('There is no video in this file.', 'Choose a file that has a picture as well as sound.')
  if (need === 'sound' && !sounds.length) throw new UserError('There is no sound in this file.', 'Choose a file that has sound.')
  const duration = num(got.data.format.duration) || num(v?.duration) || num(sounds[0]?.duration)
  if (duration <= 0) throw unreadable('No duration found')
  const turned = Math.abs(v?.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? 0) % 180 === 90
  const sar = ratio(v?.sample_aspect_ratio) || 1
  const wide = v ? Math.round(v.width! * sar) : 0
  const tag = (name: string): string => { const pool = { ...sounds[0]?.tags, ...got.data.format.tags }; return Object.entries(pool).find(([k]) => k.toLowerCase() === name)?.[1] ?? '' }
  return {
    duration, size,
    video: v ? {
      index: v.index, codec: v.codec_name ?? 'unknown', width: turned ? v.height! : wide, height: turned ? wide : v.height!, fps: ratio(v.avg_frame_rate) || ratio(v.r_frame_rate) || 30,
      pixels: v.pix_fmt ?? '', hdr: ['smpte2084', 'arib-std-b67'].includes(v.color_transfer ?? ''), square: Math.abs(sar - 1) < 0.001
    } : null,
    sounds: sounds.map((s) => ({ index: s.index, codec: s.codec_name!, channels: s.channels ?? 2, rate: num(s.sample_rate) || 48000, bitrate: num(s.bit_rate), bits: num(s.bits_per_raw_sample) || (s.bits_per_sample ?? 0), language: s.tags?.['language'] ?? '' })),
    subtitles: all.filter((s) => s.codec_type === 'subtitle').map((s) => ({ index: s.index, codec: s.codec_name ?? '', language: s.tags?.['language'] ?? '' })),
    cover: all.find((s) => s.codec_type === 'video' && s.disposition?.['attached_pic'])?.index ?? null,
    tags: { title: tag('title'), artist: tag('artist') }
  }
}

export const mediaQuery = async (ctx: BaseContext, input: unknown): Promise<QueryAnswer> => {
  const { path, need } = z.object({ path: z.string(), need: z.enum(['video', 'sound', 'any']).default('any') }).parse(input)
  return { data: await readMedia(ctx, path, need) }
}

export type Quality = 'high' | 'good' | 'small'
/** Lower is better. Each codec has its own scale. */
const LEVEL: Record<Codec, Record<Quality, number>> = { h264: { high: 17, good: 21, small: 26 }, hevc: { high: 19, good: 24, small: 29 }, vp9: { high: 22, good: 31, small: 38 } }

export interface Encoder { /** ffmpeg's name, such as "h264_nvenc". */ name: string; card: boolean; /** The last filter: the pixel layout this encoder wants. */ format(deep: boolean): string; args(q: Quality): string[] }

const CARDS = [['nvenc', 'NVIDIA'], ['qsv', 'Intel'], ['amf', 'AMD']] as const

function software(codec: Codec): Encoder {
  return {
    name: { h264: 'libx264', hevc: 'libx265', vp9: 'libvpx-vp9' }[codec], card: false, format: (deep) => `format=${deep && codec !== 'h264' ? 'yuv420p10le' : 'yuv420p'}`,
    args: (q) => codec === 'h264' ? ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(LEVEL.h264[q])]
      : codec === 'hevc' ? ['-c:v', 'libx265', '-preset', 'medium', '-crf', String(LEVEL.hevc[q]), '-x265-params', 'log-level=error']
        : ['-c:v', 'libvpx-vp9', '-crf', String(LEVEL.vp9[q]), '-b:v', '0', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-tile-columns', '2']
  }
}

function onCard(codec: 'h264' | 'hevc', kind: (typeof CARDS)[number][0]): Encoder {
  const n = (q: Quality): string => String(LEVEL[codec][q] + 2)
  return {
    name: `${codec}_${kind}`, card: true, format: (deep) => `format=${deep && codec === 'hevc' ? 'p010le' : 'nv12'}`,
    args: (q) => ['-c:v', `${codec}_${kind}`, ...(kind === 'nvenc' ? ['-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', n(q), '-b:v', '0', '-spatial-aq', '1'] : kind === 'qsv' ? ['-preset', 'slower', '-global_quality', n(q)] : ['-quality', 'quality', '-rc', 'cqp', '-qp_i', n(q), '-qp_p', n(q)])]
  }
}

const found = new Map<string, Encoder | null>()
/** The graphics card's own encoder, proven with a short real encode. Null when there is none that works. */
export async function cardEncoder(ctx: BaseContext, codec: Codec): Promise<Encoder | null> {
  if (codec === 'vp9') return null
  const known = found.get(codec)
  if (known !== undefined) return known
  for (const [kind] of CARDS) {
    const e = onCard(codec, kind)
    const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=0.4', '-vf', e.format(false), ...e.args('good'), '-f', 'null', '-'])
    if (r.code === 0 && !/error|failed|nothing was written/i.test(r.stderr)) { found.set(codec, e); return e }
  }
  found.set(codec, null)
  return null
}

export const cardQuery = async (ctx: BaseContext): Promise<QueryAnswer> => {
  const e = await cardEncoder(ctx, 'h264')
  return { data: e ? CARDS.find(([k]) => e.name.endsWith(k))![1] : null }
}

/** Encodes on the graphics card when asked and able. If the card gives up, the processor does it instead. */
export async function encodeWith(ctx: BaseContext, codec: Codec, card: boolean, build: (e: Encoder) => string[], seconds: number, say: (f: number, note: string) => void, cwd?: string): Promise<void> {
  const speed = (s: string): string => (s ? `, ${s} speed` : '')
  const quick = card ? await cardEncoder(ctx, codec) : null
  if (quick) {
    try {
      return await encode(ctx, build(quick), seconds, (f, s) => say(f, `Encoding on the graphics card${speed(s)}`), cwd)
    } catch (e) {
      if (ctx.signal.aborted || (e instanceof UserError && /drive is full/.test(e.message))) throw e
      // Cards refuse some sizes and run out of sessions while games use them.
    }
  }
  await encode(ctx, build(software(codec)), seconds, (f, s) => say(f, `${quick ? 'The graphics card could not do it, so the processor is encoding' : 'Encoding'}${speed(s)}`), cwd)
}

const LAYOUT: Record<number, string> = { 1: 'mono', 2: 'stereo', 3: '2.1', 4: 'quad', 5: '5.0', 6: '5.1', 7: '6.1', 8: '7.1' }
/** Sound settings for one output stream. */
export function soundArgs(kind: 'aac' | 'opus', channels: number, at: string): string[] {
  const n = Math.min(8, Math.max(1, channels))
  return kind === 'aac' ? [`-c:${at}`, 'aac', `-b:${at}`, `${Math.min(512, n === 1 ? 128 : 96 * n)}k`]
    // Opus only accepts the plain form of each speaker layout.
    : [`-c:${at}`, 'libopus', `-b:${at}`, `${n === 1 ? 96 : 80 * n}k`, `-filter:${at}`, `aformat=channel_layouts=${LAYOUT[n] ?? 'stereo'}:sample_rates=48000`]
}
/** Gives pixels that are not square their true width, so every player shows the same shape. */
export const SQUARE = 'scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1'
/** Settings the container itself needs. */
export const wrap = (to: Container | 'm4v', codec?: string): string[] => (['mp4', 'mov', 'm4v'].includes(to) ? ['-movflags', '+faststart', ...(codec === 'hevc' ? ['-tag:v', 'hvc1'] : [])] : [])
