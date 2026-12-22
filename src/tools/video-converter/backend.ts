import { extname } from 'node:path'
import { defineBackend } from '../../shared/backend'
import { cardQuery, encodeWith, mediaQuery, readMedia, soundArgs, SQUARE, wrap, type Encoder } from '../../worker/codecs'
import { encode, frameQuery, TO_SDR } from '../../worker/ffmpeg'
import { convertOptions, plan } from './options'

export default defineBackend({
  options: convertOptions,
  queries: { media: mediaQuery, card: cardQuery, frame: frameQuery },
  async run(ctx) {
    const o = ctx.options
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const say = (f: number, note: string): void => ctx.progress((i + f) / total, total > 1 ? `Video ${i + 1} of ${total}. ${note}` : note)
      say(0, 'Reading the video')
      const m = await readMedia(ctx, file, 'video')
      const p = plan(m, o)
      if (p.dropped) ctx.warn(file.split(/[\\/]/).at(-1)!, `Its subtitles are pictures, which only MKV can hold, so ${p.dropped === 1 ? 'they were' : `${p.dropped} tracks were`} left out.`)
      const others = [
        ...p.sounds.flatMap((s, n) => ['-map', `0:${s.index}`, ...(s.make ? soundArgs(s.make, s.channels, `a:${n}`) : [`-c:a:${n}`, 'copy'])]),
        ...p.subtitles.flatMap((s, n) => ['-map', `0:${s.index}`, `-c:s:${n}`, o.to === 'mkv' ? (s.codec === 'mov_text' ? 'srt' : 'copy') : o.to === 'webm' ? 'webvtt' : 'mov_text']),
        // Fonts that styled subtitles need.
        ...(o.to === 'mkv' && /^\.mkv$/i.test(extname(file)) ? ['-map', '0:t?', '-c:t', 'copy'] : []),
        '-map_metadata', '0', '-map_chapters', '0'
      ]
      const same = extname(file).slice(1).toLowerCase() === o.to
      await ctx.output({ from: file, suffix: same ? '-converted' : '', ext: o.to }, async (temp) => {
        if (!p.picture) {
          // Old AVI and TS files leave gaps in their times that other containers refuse.
          return encode(ctx, ['-fflags', '+genpts', '-i', file, '-map', `0:${m.video!.index}`, '-c:v', 'copy', ...others, ...wrap(o.to, m.video!.codec), temp], m.duration, (f) => say(f, 'Copying the picture as it is'))
        }
        const flat = m.video!.hdr && p.picture === 'h264'
        const deep = !flat && /10|12/.test(m.video!.pixels)
        const build = (e: Encoder): string[] => ['-i', file, '-map', `0:${m.video!.index}`, '-vf', [...(flat ? [TO_SDR] : []), SQUARE, e.format(deep)].join(','), ...e.args(o.quality), ...others, ...wrap(o.to, p.picture!), temp]
        await encodeWith(ctx, p.picture, o.card, build, m.duration, say)
      })
    })
  }
})
