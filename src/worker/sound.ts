import { randomUUID } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { UserError, type BaseContext, type QueryAnswer } from '../shared/backend'
import type { Media } from '../shared/media'
import { readMedia } from './codecs'

/** The loudest moment in each slice of a file, from 0 to 1. */
export async function peaks(ctx: BaseContext, file: string, m: Media, points: number): Promise<number[]> {
  // Low enough for hours of sound to stay small, high enough to catch every beat.
  const rate = Math.max(400, Math.min(8000, Math.ceil((points * 40) / m.duration)))
  const to = join(ctx.tempDir, `wave-${randomUUID()}.raw`)
  try {
    // Taking single samples would miss short peaks, so the sound is kept at a rate that holds them and only then measured.
    const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-map', `0:${m.sounds[0]!.index}`, '-ac', '1', '-ar', String(Math.max(rate, 8000)), '-c:a', 'pcm_s8', '-f', 's8', '-y', to])
    if (r.code !== 0) throw new UserError('This sound could not be read.', 'It may be damaged. Try playing it in VLC to check.', r.stderr)
    const data = await readFile(to)
    const out = new Array<number>(points).fill(0)
    for (let i = 0; i < data.length; i++) {
      const at = Math.min(points - 1, Math.floor((i / data.length) * points))
      const v = Math.abs(data.readInt8(i)) / 128
      if (v > out[at]!) out[at] = v
    }
    return out.map((v) => Math.round(v * 1000) / 1000)
  } finally {
    await rm(to, { force: true })
  }
}
export const waveQuery = async (ctx: BaseContext, input: unknown): Promise<QueryAnswer> => {
  const { path, points } = z.object({ path: z.string(), points: z.number().int().min(50).max(4000) }).parse(input)
  return { data: await peaks(ctx, path, await readMedia(ctx, path, 'sound'), points) }
}

/** How one stream of sound is written in each kind of file. */
export function audioCodec(ext: string, rate: number, channels: number, deep: boolean): string[] {
  const k = ['-b:a', `${rate}k`]
  switch (ext) {
    case 'mp3': return ['-c:a', 'libmp3lame', ...k, '-ac', String(Math.min(2, channels))]
    case 'm4a': case 'mp4': case 'mov': case 'm4v': case 'aac': return ['-c:a', 'aac', ...k]
    case 'wav': return ['-c:a', deep ? 'pcm_s24le' : 'pcm_s16le']
    case 'flac': return ['-c:a', 'flac', '-sample_fmt', deep ? 's32' : 's16', ...(deep ? ['-bits_per_raw_sample', '24'] : [])]
    // Vorbis has no 320 kbps setting below two channels.
    case 'ogg': return ['-c:a', 'libvorbis', '-q:a', String({ 96: 2, 128: 4, 192: 6, 256: 8, 320: 9 }[rate] ?? 6)]
    case 'opus': case 'webm': return ['-c:a', 'libopus', '-b:a', `${Math.min(rate, 256 * channels)}k`, ...(channels > 2 ? ['-ac', '2'] : [])]
    default: return ['-c:a', 'aac', ...k]
  }
}
/** Album art, for the kinds of file that can hold it. */
export const coverArgs = (m: Media, ext: string): string[] => (m.cover !== null && ['mp3', 'm4a', 'flac'].includes(ext) ? ['-map', `0:${m.cover}`, '-c:v', 'copy', '-disposition:v:0', 'attached_pic', ...(ext === 'mp3' ? ['-id3v2_version', '3'] : [])] : ['-vn'])
/** Rates Opus and MP3 accept. Anything else is brought to the nearest usual one. */
export const sampleRate = (ext: string, rate: number): number => (['opus', 'webm'].includes(ext) ? 48000 : ext === 'mp3' ? (rate >= 48000 ? 48000 : [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100].find((r) => r >= rate) ?? 44100) : ['m4a', 'aac', 'mp4', 'mov', 'm4v'].includes(ext) ? Math.min(rate, 96000) : rate)
export const isDeep = (s: Media['sounds'][number]): boolean => s.bits > 16 || /s24|s32|f32|f64/.test(s.codec)
