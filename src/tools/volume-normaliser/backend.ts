import { extname } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { VIDEO } from '../../shared/extensions'
import { keepsPicture, type Container, type Media } from '../../shared/media'
import { mediaQuery, readMedia, soundArgs, wrap } from '../../worker/codecs'
import { encode, frameQuery } from '../../worker/ffmpeg'
import { audioCodec, coverArgs, isDeep, sampleRate, waveQuery } from '../../worker/sound'
import { levelOptions, plan, SILENT, type LevelOptions, type Loudness } from './options'

async function measure(ctx: BaseContext, file: string, m: Media, say: (f: number) => void = () => {}, first = ''): Promise<Loudness> {
  const r = await ctx.spawn('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-progress', 'pipe:1', '-i', file, '-map', `0:${m.sounds[0]!.index}`, '-af', `${first}loudnorm=print_format=json`, '-f', 'null', '-'], {
    onLine: (l, from) => { const t = from === 'out' && /^out_time_us=(\d+)/.exec(l); if (t) say(Math.min(1, Number(t[1]) / 1e6 / m.duration)) }
  })
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(r.stderr)?.[0]
  if (r.code !== 0 || !json) throw new UserError('This sound could not be measured.', 'It may be damaged. Try playing it in VLC to check.', r.stderr)
  const n = (v: unknown, low: number): number => (Number.isFinite(Number(v)) ? Number(v) : low)
  const got = JSON.parse(json) as Record<string, string>
  return { loudness: n(got['input_i'], -99), peak: n(got['input_tp'], -99), range: n(got['input_lra'], 0), threshold: n(got['input_thresh'], -99), duration: m.duration }
}

const TRIES = 4
/** Beyond this, holding back the peaks would be heard. */
const MOST_EXTRA = 12

/**
 * Turns the volume up or down. Only when that would clip are the loudest moments held back too.
 * Holding them back makes the whole a little quieter, so the result is measured and the gain corrected.
 */
async function reach(ctx: BaseContext, file: string, m: Media, l: Loudness, o: LevelOptions, say: (f: number) => void): Promise<string> {
  const { gain, squeeze } = plan(l, o)
  if (!squeeze) return `volume=${gain.toFixed(3)}dB`
  // Peaks between two samples count as well, so the limiter works on four times as many.
  const chain = (g: number): string => `volume=${g.toFixed(3)}dB,aresample=192000,alimiter=limit=${(10 ** ((o.peak - 0.3) / 20)).toFixed(5)}:attack=5:release=80:level=0:latency=1`
  let g = gain
  for (let n = 0; n < TRIES; n++) {
    const now = await measure(ctx, file, m, (f) => say((n + f) / TRIES), `${chain(g)},`)
    const short = o.target - now.loudness
    if (Math.abs(short) < 0.4 || g >= gain + MOST_EXTRA) break
    g = Math.min(gain + MOST_EXTRA, g + short * 1.25)
  }
  return chain(g)
}

export default defineBackend({
  options: levelOptions,
  queries: {
    media: mediaQuery, frame: frameQuery, wave: waveQuery,
    measure: async (ctx, input) => { const { path } = z.object({ path: z.string() }).parse(input); return { data: await measure(ctx, path, await readMedia(ctx, path, 'sound')) } }
  },
  async run(ctx) {
    const o = ctx.options
    const total = ctx.files.length
    const shares = new Array<number>(total).fill(0)
    const say = (i: number, f: number, note: string): void => { shares[i] = f; ctx.progress(shares.reduce((a, b) => a + b, 0) / total, total > 1 ? `${shares.filter((x) => x >= 1).length} of ${total} done` : note) }
    await ctx.eachFile(async (file, i) => {
      try {
        const m = await readMedia(ctx, file, 'sound')
        const s = m.sounds[0]!
        const l = await measure(ctx, file, m, (f) => say(i, f * 0.3, 'Measuring how loud it is'))
        if (l.loudness < SILENT) throw new UserError('This is silent, or almost silent.', 'There is nothing to bring to a level.')
        const from = extname(file).slice(1).toLowerCase()
        const video = m.video !== null && VIDEO.includes(from)
        const af = `${await reach(ctx, file, m, l, o, (f) => say(i, 0.3 + f * 0.3, 'Finding the right level'))},aresample=${sampleRate(video ? 'mp4' : from, s.rate)}`
        const report = (f: number): void => say(i, 0.6 + f * 0.39, 'Setting the level')
        if (video) {
          const to: Container = from === 'mp4' || from === 'm4v' ? 'mp4' : from === 'mov' || from === 'webm' ? from : keepsPicture(m, 'mp4') && from !== 'mkv' ? 'mp4' : 'mkv'
          return void (await ctx.output({ from: file, suffix: '-level', ext: to }, (temp) => encode(ctx, [
            '-i', file, '-map', `0:${m.video!.index}`, '-c:v', 'copy', '-map', `0:${s.index}`, ...(to === 'webm' ? ['-filter:a:0', `${af},aformat=channel_layouts=${s.channels > 1 ? 'stereo' : 'mono'}`, '-c:a', 'libopus', '-b:a', '160k'] : ['-filter:a:0', af, ...soundArgs('aac', s.channels, 'a:0')]), ...(to === 'webm' ? [] : ['-map', '0:s?', '-c:s', 'copy']), '-map_metadata', '0', ...wrap(to, m.video!.codec), temp
          ], m.duration, report)))
        }
        // WMA can be read but not written well, and plain AAC has no place for tags.
        const ext = from === 'wma' || from === 'aac' ? 'm4a' : from
        const rate = [96, 128, 192, 256, 320].find((r) => r * 1000 >= (s.bitrate || 192_000) * 0.97) ?? 320
        await ctx.output({ from: file, suffix: '-level', ext }, (temp) => encode(ctx, ['-i', file, '-map', `0:${s.index}`, '-af', af, ...audioCodec(ext, rate, s.channels, isDeep(s)), ...coverArgs(m, ext), '-map_metadata', '0', temp], m.duration, report))
      } finally {
        say(i, 1, 'Finished')
      }
    }, 3)
  }
})
