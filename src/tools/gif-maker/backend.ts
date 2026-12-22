import { randomUUID } from 'node:crypto'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { defineBackend, UserError, type BaseContext } from '../../shared/backend'
import { mediaQuery, readMedia, SQUARE } from '../../worker/codecs'
import { encode, frameQuery, openPart, stripQuery, TO_SDR } from '../../worker/ffmpeg'
import { gifOptions, LONGEST, SAMPLE, sampleInput, type GifOptions } from './options'

/** Two passes: the first chooses the 256 colours that suit this clip best, the second draws with them. */
async function makeGif(ctx: BaseContext, file: string, o: GifOptions, hdr: boolean, to: string, say: (f: number, note: string) => void): Promise<void> {
  const length = o.end - o.start
  const c = o.crop
  const { input, trim } = openPart(file, o.start, length)
  const base = [trim, ...(hdr ? [TO_SDR] : []), SQUARE, ...(c ? [`crop=${c.width}:${c.height}:${c.left}:${c.top}`] : []), `fps=${o.fps}`, `scale=${o.width}:-1:flags=lanczos`].join(',')
  const palette = join(ctx.tempDir, `palette-${randomUUID()}.png`)
  try {
    await encode(ctx, [...input, '-map', '0:V:0', '-vf', `${base},palettegen=stats_mode=${o.mix === 'none' ? 'full' : 'diff'}`, '-update', '1', '-frames:v', '1', palette], length, (f) => say(f * 0.4, 'Choosing the colours'))
    const mix = { pattern: 'dither=bayer:bayer_scale=4', smooth: 'dither=sierra2_4a', none: 'dither=none' }[o.mix]
    await encode(ctx, [...input, '-i', palette, '-filter_complex', `[0:V:0]${base}[x];[x][1:v]paletteuse=${mix}:diff_mode=rectangle`, '-an', '-loop', o.loop ? '0' : '-1', '-f', 'gif', to], length, (f) => say(0.4 + f * 0.6, 'Drawing the GIF'))
  } finally {
    await rm(palette, { force: true })
  }
}

export default defineBackend({
  options: gifOptions,
  queries: {
    media: mediaQuery, strip: stripQuery, frame: frameQuery,
    /** A real GIF of the first seconds, to look at and to judge the size by. */
    async sample(ctx, input) {
      const { path, ...o } = sampleInput.parse(input)
      const m = await readMedia(ctx, path, 'video')
      const end = Math.min(o.end, m.duration)
      const part = { ...o, end: Math.min(end, o.start + SAMPLE) }
      const to = join(ctx.tempDir, `sample-${randomUUID()}.gif`)
      await makeGif(ctx, path, part, m.video!.hdr, to, () => {})
      const { size } = await stat(to)
      return { files: [to], data: { size, whole: end - o.start <= SAMPLE + 0.01, guess: Math.round(size * ((end - o.start) / (part.end - part.start))) } }
    }
  },
  async run(ctx) {
    const file = ctx.files[0]!
    const m = await readMedia(ctx, file, 'video')
    const o = { ...ctx.options, end: Math.min(ctx.options.end, m.duration) }
    if (o.end - o.start < 0.04) throw new UserError('The start is past the end of this video.', 'Choose an earlier start.')
    if (o.end - o.start > LONGEST + 0.01) throw new UserError(`A GIF can be up to ${LONGEST} seconds here.`, 'Choose a shorter part. For anything longer, a video is far smaller and looks better.')
    await ctx.output({ from: file, ext: 'gif' }, (temp) => makeGif(ctx, file, o, m.video!.hdr, temp, (f, note) => ctx.progress(f, note)))
  }
})
