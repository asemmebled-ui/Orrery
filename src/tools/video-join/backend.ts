import { randomUUID } from 'node:crypto'
import { extname, join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import type { Media } from '../../shared/media'
import { cardQuery, encodeWith, readMedia, soundArgs, SQUARE, wrap } from '../../worker/codecs'
import { encode, frameQuery, TO_SDR } from '../../worker/ffmpeg'
import { joinedSize, joinOptions, matches, MOST } from './options'

/** The rarely shown details that must also agree before clips can be joined untouched. */
async function sameInside(ctx: BaseContext, files: string[]): Promise<boolean> {
  const seen = await Promise.all(files.map(async (f) => (await ctx.spawn('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,profile,level,time_base,has_b_frames,sample_rate,channels:stream_side_data=rotation', '-of', 'csv=p=0', f])).stdout.trim()))
  return seen.every((s) => s === seen[0])
}

export default defineBackend({
  options: joinOptions,
  queries: {
    card: cardQuery, frame: frameQuery,
    async all(ctx, input) {
      const { paths } = z.object({ paths: z.array(z.string()).max(MOST) }).parse(input)
      const media = await Promise.all(paths.map((p) => readMedia(ctx, p, 'video').catch((e: unknown) => { if (ctx.signal.aborted) throw e; return null })))
      const good = media.filter((m): m is Media => m !== null)
      return { data: { media, same: good.length === media.length && matches(good) && await sameInside(ctx, paths) } }
    }
  },
  async run(ctx) {
    const { files, options: o } = ctx
    if (files.length < 2) throw new UserError('Joining needs at least two clips.', 'Add another clip.')
    if (files.length > MOST) throw new UserError(`Up to ${MOST} clips can be joined at once.`, 'Join them in groups, then join the results.')
    ctx.progress(null, 'Reading the clips')
    const all: Media[] = []
    for (const f of files) {
      ctx.signal.throwIfAborted()
      all.push(await readMedia(ctx, f, 'video').catch((e: unknown) => {
        if (!(e instanceof UserError)) throw e
        throw new UserError(`"${f.split(/[\\/]/).at(-1)}" could not be read.`, `${e.message} Take it out of the list and try again.`, e.detail)
      }))
    }
    const seconds = all.reduce((n, m) => n + m.duration, 0)
    const ext = extname(files[0]!).slice(1).toLowerCase()
    if (o.fast && matches(all) && await sameInside(ctx, files)) {
      const list = join(ctx.tempDir, `list-${randomUUID()}.txt`)
      await writeFile(list, files.map((f) => `file '${f.replace(/'/g, `'\\''`)}'`).join('\n'))
      const to = ext === 'mkv' || ext === 'mov' ? ext : 'mp4'
      await ctx.output({ from: files[0]!, suffix: '-joined', ext: to }, (temp) => encode(ctx, ['-f', 'concat', '-safe', '0', '-i', list, '-map', '0:V:0', '-map', '0:a:0?', '-c', 'copy', ...wrap(to, all[0]!.video!.codec), temp], seconds, (f) => ctx.progress(f, 'Joining without encoding')))
      return
    }
    const { width, height, fps } = joinedSize(all, o)
    const loud = all.some((m) => m.sounds.length)
    // Every clip is brought to one size, rate and sound layout. A silent clip gets silence, so later sound stays in step.
    const parts = all.map((m, i) => {
      const v = m.video!
      const shape = o.fill === 'bars' ? `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2` : `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height}`
      const picture = `[${i}:${v.index}]${[...(v.hdr ? [TO_SDR] : []), SQUARE, shape, 'setsar=1', `fps=${fps.toFixed(4)}`, 'format=yuv420p', 'setpts=PTS-STARTPTS'].join(',')}[v${i}]`
      const length = m.duration.toFixed(4)
      const sound = !loud ? '' : m.sounds[0] ? `;[${i}:${m.sounds[0].index}]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${length},asetpts=PTS-STARTPTS[a${i}]` : `;anullsrc=r=48000:cl=stereo,atrim=0:${length}[a${i}]`
      return picture + sound
    })
    await ctx.output({ from: files[0]!, suffix: '-joined', ext: 'mp4' }, (temp) => encodeWith(ctx, 'h264', o.card, (e) => [
      ...files.flatMap((f) => ['-i', f]), '-filter_complex', [...parts, `${all.map((_, i) => `[v${i}]${loud ? `[a${i}]` : ''}`).join('')}concat=n=${all.length}:v=1:a=${loud ? 1 : 0}[v]${loud ? '[a]' : ''}`, `[v]${e.format(false)}[out]`].join(';'),
      '-map', '[out]', ...e.args(o.quality), ...(loud ? ['-map', '[a]', ...soundArgs('aac', 2, 'a:0')] : []), ...wrap('mp4'), temp
    ], seconds, (f, note) => ctx.progress(f, note)))
  }
})
