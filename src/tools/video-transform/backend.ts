import { extname } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { cardQuery, encodeWith, mediaQuery, readMedia, soundArgs, SQUARE, wrap } from '../../worker/codecs'
import { frameQuery, TO_SDR } from '../../worker/ffmpeg'
import { changes, resultSize, transformOptions } from './options'

/** ffmpeg changes tempo by at most half in one step, so slower speeds take two. The pitch stays the same. */
export const tempo = (speed: number): string => (speed < 0.5 ? `atempo=0.5,atempo=${(speed / 0.5).toFixed(6)}` : `atempo=${speed.toFixed(6)}`)

export default defineBackend({
  options: transformOptions,
  queries: { media: mediaQuery, card: cardQuery, frame: frameQuery },
  async run(ctx) {
    const o = ctx.options
    if (!changes(o)) throw new UserError('There is nothing to change yet.', 'Crop, turn or resize the video, or choose another speed.')
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const say = (f: number, note: string): void => ctx.progress((i + f) / total, total > 1 ? `Video ${i + 1} of ${total}. ${note}` : note)
      say(0, 'Reading the video')
      const m = await readMedia(ctx, file, 'video')
      const v = m.video!
      const turned = o.turn % 2 ? { width: v.height, height: v.width } : v
      const c = o.crop
      if (c && (c.left + c.width > turned.width + 1 || c.top + c.height > turned.height + 1)) throw new UserError('The crop reaches past the edge of this video.', 'Videos of different sizes need to be cropped one at a time.')
      const size = resultSize(v, o)
      const ext = extname(file).slice(1).toLowerCase()
      const to = ext === 'mkv' || ext === 'mov' ? ext : 'mp4'
      const seconds = m.duration / o.speed
      const sound = o.sound ? m.sounds[0] : undefined
      const filters = [
        ...(v.hdr ? [TO_SDR] : []), SQUARE, ...(o.mirror ? ['hflip'] : []), ...(o.flip ? ['vflip'] : []), ...[[], ['transpose=1'], ['transpose=1', 'transpose=1'], ['transpose=2']][o.turn]!,
        ...(c ? [`crop=${c.width}:${c.height}:${c.left}:${c.top}`] : []), `scale=${size.width}:${size.height}:flags=lanczos`, 'setsar=1',
        // Speeding up would otherwise keep every picture, and make 60 fps into 480.
        ...(o.speed !== 1 ? [`setpts=PTS/${o.speed}`, `fps=${Math.min(v.fps, 120).toFixed(4)}`] : [])
      ]
      await ctx.output({ from: file, suffix: '-edited', ext: to }, (temp) => encodeWith(ctx, 'h264', o.card, (e) => [
        '-i', file, '-map', `0:${v.index}`, '-vf', [...filters, e.format(false)].join(','), ...e.args(o.quality),
        ...(sound ? ['-map', `0:${sound.index}`, ...(o.speed !== 1 ? ['-af', tempo(o.speed)] : []), ...soundArgs('aac', sound.channels, 'a:0')] : ['-an']), '-map_metadata', '0', ...wrap(to), temp
      ], seconds, say))
    })
  }
})
