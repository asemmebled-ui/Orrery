import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { encode, frameQuery, probe, probeQuery, TO_SDR } from '../../worker/ffmpeg'
import { compressOptions, plan } from './plan'

export default defineBackend({
  options: compressOptions,
  queries: { probe: probeQuery, frame: frameQuery },
  async run(ctx) {
    const { target } = ctx.options
    const limit = target * 1e6
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const say = (f: number | null, note: string): void => ctx.progress(f === null ? null : (i + f) / total, total > 1 ? `Video ${i + 1} of ${total}. ${note}` : note)
      say(total > 1 ? 0 : null, 'Reading the video')
      const info = await probe(ctx, file)
      if (info.size <= limit) throw new UserError(`This video is already under ${target} MB.`, 'Use it as it is, or choose a smaller size.')
      const p = plan(info, ctx.options)
      if (!p) throw new UserError(`This video is too long to fit in ${target} MB.`, 'Trim it first, or choose a larger size.')
      const log = join(ctx.tempDir, `pass-${randomUUID()}`)
      const picture = (k: number): string[] => [
        '-map', '0:v:0', '-vf', [...(info.hdr ? [TO_SDR] : []), ...(p.fps < info.fps - 0.01 ? [`fps=${p.fps}`] : []), `scale=${p.width}:${p.height}:flags=lanczos`, 'setsar=1', 'format=yuv420p'].join(','),
        '-c:v', 'libx264', '-preset', 'medium', '-b:v', `${k}k`, '-maxrate', `${Math.round(k * 2.5)}k`, '-bufsize', `${k * 5}k`, '-passlogfile', log
      ]
      const speed = (s: string): string => (s ? `, ${s} speed` : '')
      await encode(ctx, ['-i', file, ...picture(p.videoK), '-pass', '1', '-an', '-f', 'null', '-'], info.duration, (f, s) => say(f * 0.35, `Studying the picture${speed(s)}`))
      await ctx.output({ from: file, suffix: `-${target}MB`, ext: 'mp4' }, async (temp) => {
        let k = p.videoK
        for (let attempt = 1; ; attempt++) {
          await encode(ctx, ['-i', file, ...picture(k), '-pass', '2', ...(p.audioK ? ['-map', '0:a:0?', '-c:a', 'aac', '-ac', p.audioK < 64 ? '1' : '2', '-b:a', `${p.audioK}k`] : ['-an']), '-map_metadata', '0', '-movflags', '+faststart', temp],
            info.duration, (f, s) => say(0.35 + f * 0.65, `${attempt === 1 ? 'Encoding' : 'Slightly too large, encoding again'}${speed(s)}`))
          const { size } = await stat(temp)
          if (size <= limit) return
          if (attempt === 4) throw new UserError(`This video could not be made to fit in ${target} MB.`, 'Trim it first, or choose a larger size.', `Last size: ${size}`)
          // Take the overshoot off the picture, plus a little to be safe.
          k = Math.max(20, Math.floor(k - (((size - limit) * 8) / info.duration / 1000) * 1.1 - k * 0.02))
        }
      })
    })
  }
})
