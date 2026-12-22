import { randomUUID } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { defineBackend, UserError } from '../../shared/backend'
import type { Container } from '../../shared/media'
import { decode, parseSubs, shiftAss, shifted, toAss, toSrt, type Cue, type SubKind } from '../../shared/subs'
import { cardQuery, encodeWith, mediaQuery, readMedia, soundArgs, SQUARE, wrap } from '../../worker/codecs'
import { encode, frameQuery, TO_SDR } from '../../worker/ffmpeg'
import { isSubFile, subtitleOptions, type SubtitleOptions } from './options'

async function readSubs(file: string, as: SubtitleOptions['encoding']): Promise<{ kind: SubKind; text: string; cues: Cue[] }> {
  if ((await stat(file)).size > 20_000_000) throw new UserError('This subtitle file is far too large.', 'Check that it really holds subtitles.')
  const kind = extname(file).slice(1).toLowerCase() as SubKind
  const text = decode(await readFile(file), as)
  const cues = parseSubs(text, kind)
  if (!cues.length) throw new UserError('No subtitles were found in this file.', 'It should hold lines with a start and an end time. Try opening it in Notepad.')
  return { kind, text, cues }
}

export default defineBackend({
  options: subtitleOptions,
  queries: {
    media: mediaQuery, card: cardQuery, frame: frameQuery,
    async cues(_, input) {
      const { path, encoding } = z.object({ path: z.string(), encoding: subtitleOptions.shape.encoding }).parse(input)
      const { kind, cues } = await readSubs(path, encoding)
      return { data: { kind, cues: cues.slice(0, 20_000) } }
    }
  },
  async run(ctx) {
    const o = ctx.options
    const [videos, subs] = [ctx.files.filter((f) => !isSubFile(f)), ctx.files.filter(isSubFile)]
    if (videos.length !== 1 || subs.length !== 1) throw new UserError('This needs one video and one subtitle file.', videos.length ? 'Add an SRT, VTT or ASS file.' : 'Add the video.')
    const [file, words] = [videos[0]!, subs[0]!]
    ctx.progress(null, 'Reading both files')
    const m = await readMedia(ctx, file, 'video')
    const v = m.video!
    const s = await readSubs(words, o.encoding)
    const cues = shifted(s.cues, o.shift)
    if (!cues.length || cues[0]!.start >= m.duration) throw new UserError('None of the words fall inside this video.', 'Check the timing, and that this subtitle file belongs to this video.')
    // The program that draws subtitles treats its file name as code, so the file gets a plain name and is opened from its own folder.
    const id = `subs-${randomUUID()}`
    if (o.how === 'burn') {
      await writeFile(join(ctx.tempDir, `${id}.ass`), s.kind === 'ass' ? shiftAss(s.text, o.shift) : toAss(cues, o.look, v.width, v.height))
      const ext = extname(file).slice(1).toLowerCase()
      const to = ext === 'mkv' || ext === 'mov' ? ext : 'mp4'
      const sound = m.sounds[0]
      return void (await ctx.output({ from: file, suffix: '-subtitled', ext: to }, (temp) => encodeWith(ctx, 'h264', o.card, (e) => [
        '-i', file, '-map', `0:${v.index}`, '-vf', [...(v.hdr ? [TO_SDR] : []), SQUARE, `ass=f=${id}.ass`, e.format(false)].join(','), ...e.args(o.quality),
        ...(sound ? ['-map', `0:${sound.index}`, ...(['aac', 'mp3', 'ac3'].includes(sound.codec) ? ['-c:a', 'copy'] : soundArgs('aac', sound.channels, 'a:0'))] : []), '-map_metadata', '0', ...wrap(to), temp
      ], m.duration, (f, note) => ctx.progress(f, note), ctx.tempDir)))
    }
    const from = extname(file).slice(1).toLowerCase()
    const to: Container = from === 'mp4' || from === 'm4v' ? 'mp4' : from === 'mov' || from === 'webm' ? from : 'mkv'
    // Only MKV keeps the fonts and colours of a styled file.
    const styled = s.kind === 'ass' && to === 'mkv'
    const path = join(ctx.tempDir, `${id}.${styled ? 'ass' : 'srt'}`)
    await writeFile(path, styled ? shiftAss(s.text, o.shift) : toSrt(cues))
    const n = m.subtitles.length
    await ctx.output({ from: file, suffix: '-subtitled', ext: to }, (temp) => encode(ctx, [
      '-i', file, '-sub_charenc', 'UTF-8', '-i', path, '-map', `0:${v.index}`, '-map', '0:a?', '-map', '0:s?', '-map', '1:0', '-c', 'copy', `-c:s:${n}`, styled ? 'ass' : to === 'webm' ? 'webvtt' : to === 'mkv' ? 'srt' : 'mov_text',
      `-metadata:s:s:${n}`, `language=${o.language}`, ...Array.from({ length: n }, (_, i) => [`-disposition:s:${i}`, '0']).flat(), `-disposition:s:${n}`, 'default', '-map_metadata', '0', ...wrap(to, v.codec), temp
    ], m.duration, (f) => ctx.progress(f, 'Adding the track. The picture is copied as it is')))
  }
})
