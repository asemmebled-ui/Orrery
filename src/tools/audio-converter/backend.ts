import { extname } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { formatTime } from '../../shared/time'
import { mediaQuery, readMedia } from '../../worker/codecs'
import { encode } from '../../worker/ffmpeg'
import { audioCodec, coverArgs, isDeep, sampleRate, waveQuery } from '../../worker/sound'
import { audioOptions } from './options'

export default defineBackend({
  options: audioOptions,
  queries: { media: mediaQuery, wave: waveQuery },
  async run(ctx) {
    const o = ctx.options
    const total = ctx.files.length
    if (o.cut && total > 1) throw new UserError('Only one file can be trimmed at a time.', 'Remove the others, or keep the whole length.')
    let done = 0
    ctx.progress(0, 'Reading the sound')
    await ctx.eachFile(async (file) => {
      const m = await readMedia(ctx, file, 'sound')
      const s = m.sounds[0]!
      const start = o.cut?.start ?? 0
      const end = Math.min(o.cut?.end ?? m.duration, m.duration)
      if (end - start < 0.05) throw new UserError('The start is past the end of this sound.', `It is ${formatTime(m.duration, 1)} long. Choose an earlier start.`)
      const length = end - start
      const channels = o.mono ? 1 : s.channels
      const filters = [
        // Cutting after decoding is exact to the sample, in every format.
        ...(o.cut ? [`atrim=${start.toFixed(6)}:${end.toFixed(6)}`, 'asetpts=PTS-STARTPTS'] : []),
        ...(o.fadeIn ? [`afade=t=in:d=${Math.min(o.fadeIn, length)}`] : []),
        ...(o.fadeOut ? [`afade=t=out:st=${Math.max(0, length - o.fadeOut).toFixed(6)}:d=${Math.min(o.fadeOut, length)}`] : [])
      ]
      const same = extname(file).slice(1).toLowerCase() === o.to
      const suffix = `${o.cut ? `-${formatTime(start, 0).replace(/:/g, '.')}-${formatTime(end, 0).replace(/:/g, '.')}` : same ? '-converted' : ''}`
      await ctx.output({ from: file, suffix, ext: o.to }, (temp) => encode(ctx, [
        ...(o.cut && start > 30 ? ['-ss', (start - 10).toFixed(6), '-copyts'] : []), '-i', file, '-map', `0:${s.index}`, ...(filters.length ? ['-af', filters.join(',')] : []),
        ...audioCodec(o.to, o.rate, channels, isDeep(s)), ...(o.mono ? ['-ac', '1'] : []), '-ar', String(sampleRate(o.to, s.rate)), ...coverArgs(m, o.to), '-map_metadata', '0', temp
      ], length, (f, speed) => { if (total === 1) ctx.progress(f, `Converting${speed ? `, ${speed} speed` : ''}`) }))
      if (total > 1) ctx.progress(++done / total, `${done} of ${total}`)
    }, 4)
  }
})
