import { extname } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { keepsSound, type Container } from '../../shared/media'
import { mediaQuery, readMedia, soundArgs, wrap } from '../../worker/codecs'
import { encode, frameQuery } from '../../worker/ffmpeg'
import { soundtrackOptions } from './options'

const OWN: Record<string, string> = { aac: 'm4a', alac: 'm4a', mp3: 'mp3', opus: 'opus', vorbis: 'ogg', flac: 'flac', ac3: 'ac3', eac3: 'eac3' }
/** Where the picture can go untouched with new sound beside it. */
const home = (file: string): Container => { const e = extname(file).slice(1).toLowerCase(); return e === 'mp4' || e === 'm4v' ? 'mp4' : e === 'mov' || e === 'webm' ? e : 'mkv' }

export default defineBackend({
  options: soundtrackOptions,
  queries: { media: mediaQuery, frame: frameQuery },
  async run(ctx) {
    const o = ctx.options
    if (o.make === 'replace' && !o.sound) throw new UserError('Choose the new sound first.', 'It can be a song, a recording, or another video.')
    const extra = o.make === 'replace' ? await readMedia(ctx, o.sound!, 'sound').catch((e: unknown) => { if (!(e instanceof UserError)) throw e; throw new UserError('The new sound could not be read.', e.hint, e.detail || e.message) }) : null
    const total = ctx.files.length
    await ctx.eachFile(async (file, i) => {
      const say = (f: number, note: string): void => ctx.progress((i + f) / total, total > 1 ? `Video ${i + 1} of ${total}. ${note}` : note)
      say(0, 'Reading the video')
      const m = await readMedia(ctx, file, o.make === 'extract' ? 'sound' : 'video')
      const own = m.sounds[0]
      if (o.make === 'extract') {
        const s = own!
        const ext = o.format === 'same' ? (OWN[s.codec] ?? (s.codec.startsWith('pcm') ? 'wav' : 'mka')) : o.format
        const deep = s.bits > 16 || /s24|s32|f32/.test(s.codec)
        const how = o.format === 'same' ? ['-c:a', 'copy'] : { mp3: ['-c:a', 'libmp3lame', '-q:a', '0', '-ac', String(Math.min(2, s.channels))], m4a: s.codec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', `${s.channels === 1 ? 128 : 128 * Math.min(4, s.channels)}k`], wav: ['-c:a', deep ? 'pcm_s24le' : 'pcm_s16le'], flac: ['-c:a', 'flac', ...(deep ? ['-sample_fmt', 's32'] : ['-sample_fmt', 's16'])] }[o.format]
        return void (await ctx.output({ from: file, ext }, (temp) => encode(ctx, ['-i', file, '-map', `0:${s.index}`, '-vn', ...how, '-map_metadata', '0', ...(ext === 'mka' ? ['-f', 'matroska'] : []), temp], m.duration, (f) => say(f, how[1] === 'copy' ? 'Copying the sound as it is' : 'Converting the sound'))))
      }
      const to = home(file)
      const picture = ['-map', `0:${m.video!.index}`, '-c:v', 'copy']
      const subs = to === 'mkv' || to === 'mp4' || to === 'mov' ? ['-map', '0:s?', '-c:s', 'copy'] : []
      if (o.make === 'mute') {
        if (!own) throw new UserError('This video is already silent.', 'There is no sound to take out.')
        return void (await ctx.output({ from: file, suffix: '-silent', ext: to }, (temp) => encode(ctx, ['-i', file, ...picture, ...subs, '-an', '-map_metadata', '0', ...wrap(to, m.video!.codec), temp], m.duration, (f) => say(f, 'Copying the picture as it is'))))
      }
      const s = extra!.sounds[0]!
      const length = m.duration.toFixed(4)
      const mixing = o.mix && own !== undefined
      // Untouched sound that already fits is copied. Anything else is encoded once.
      const plain = !mixing && !o.loop && o.newVolume === 1 && o.delay === 0 && keepsSound(s.codec, to) && extra!.duration >= m.duration - 0.05
      const ready = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
      const filter = [
        `[1:${s.index}]${ready},volume=${o.newVolume}${o.delay ? `,adelay=${Math.round(o.delay * 1000)}:all=1` : ''},apad,atrim=0:${length}[new]`,
        ...(mixing ? [`[0:${own.index}]${ready},volume=${o.ownVolume},apad,atrim=0:${length}[own]`, '[own][new]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.97:level=0[a]'] : [])
      ].join(';')
      await ctx.output({ from: file, suffix: '-new sound', ext: to }, (temp) => encode(ctx, [
        '-i', file, ...(o.loop ? ['-stream_loop', '-1'] : []), '-i', o.sound!, ...(plain ? [] : ['-filter_complex', filter]), ...picture, ...subs,
        ...(plain ? ['-map', `1:${s.index}`, '-c:a', 'copy'] : ['-map', mixing ? '[a]' : '[new]', ...(to === 'webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : soundArgs('aac', 2, 'a:0'))]), '-t', length, '-map_metadata', '0', '-map_chapters', '0', ...wrap(to, m.video!.codec), temp
      ], m.duration, (f) => say(f, 'Copying the picture, adding the sound')))
    })
  }
})
