import { extname } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import { formatTime } from '../../shared/time'
import { encode, frameQuery, keyBefore, openAt, openAtKey, probe, probeQuery, stripQuery, TO_SDR } from '../../worker/ffmpeg'
import { trimOptions } from './options'

export default defineBackend({
  options: trimOptions,
  queries: {
    probe: probeQuery, strip: stripQuery, frame: frameQuery,
    async key(ctx, input) {
      const { path, at } = z.object({ path: z.string(), at: z.number().min(0) }).parse(input)
      return { data: (await keyBefore(ctx, path, at)).at }
    }
  },
  async run(ctx) {
    const file = ctx.files[0]!
    const { start, mode } = ctx.options
    ctx.progress(null, 'Reading the video')
    const info = await probe(ctx, file)
    if (start >= info.duration - 0.04) throw new UserError('The start is past the end of this video.', `It is ${formatTime(info.duration)} long. Choose an earlier start.`)
    const end = Math.min(ctx.options.end, info.duration)
    const ext = extname(file).slice(1).toLowerCase()
    const label = (t: number): string => formatTime(t, 0).replace(/:/g, '.')
    const suffix = `-${label(start)}-${label(end)}`
    const report = (f: number, speed: string): void => ctx.progress(f, [mode === 'fast' ? 'Copying' : 'Encoding', speed && `${speed} speed`].filter(Boolean).join(', '))
    if (mode === 'fast') {
      const key = await keyBefore(ctx, file, start)
      const from = key.at
      const length = end - from
      await ctx.output({ from: file, suffix }, (temp) => encode(ctx, [
        ...openAtKey(file, key), '-t', length.toFixed(6),
        '-map', '0:v:0', '-map', '0:a?', '-map', '0:s?', '-c', 'copy', '-map_metadata', '0',
        // MP4 and MOV can note where playback begins. Other formats need their times moved to zero.
        ...(['mp4', 'mov', 'm4v'].includes(ext) ? ['-movflags', '+faststart'] : ['-avoid_negative_ts', 'make_zero']), ...(ext === 'm4v' ? ['-f', 'mp4'] : []), temp
      ], length, report))
      return { start: from, end }
    }
    const length = end - start
    const filters = [...(info.hdr ? [TO_SDR] : []), 'scale=trunc(iw/2)*2:trunc(ih/2)*2', 'format=yuv420p']
    await ctx.output({ from: file, suffix, ext: ['mkv', 'mov'].includes(ext) ? ext : 'mp4' }, (temp) => encode(ctx, [
      ...openAt(file, start), '-t', length.toFixed(6), '-map', '0:v:0', '-map', '0:a?', '-vf', filters.join(','),
      '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-map_metadata', '0', ...(ext === 'mkv' ? [] : ['-movflags', '+faststart']), temp
    ], length, report))
    return { start, end }
  }
})
