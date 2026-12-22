import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { defineBackend, UserError } from '../../shared/backend'
import { recordOptions } from '../../shared/record'
import { cardQuery, encodeWith, readMedia, soundArgs, wrap } from '../../worker/codecs'
import { encode } from '../../worker/ffmpeg'

/** "2026-12-22 15.40.12", in local time. */
export const stamp = (at: number): string => { const d = new Date(at); const two = (n: number): string => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}` }

export default defineBackend({
  options: recordOptions,
  queries: { card: cardQuery },
  async run(ctx) {
    const o = ctx.options
    ctx.title(`Recording ${stamp(o.at)}`)
    ctx.progress(null, 'Reading the recording')
    // A live recording has no length written in it, and may end abruptly. Copying it once settles both.
    const whole = join(ctx.tempDir, `whole-${randomUUID()}.mkv`)
    try {
      const r = await ctx.spawn('ffmpeg', ['-v', 'error', '-nostdin', '-fflags', '+genpts+discardcorrupt', '-i', ctx.files[0]!, '-map', '0', '-c', 'copy', '-y', whole])
      const m = await readMedia(ctx, whole, 'video').catch(() => { throw new UserError('This recording could not be read.', 'It may have been stopped before anything was written.', r.stderr) })
      const v = m.video!
      const sound = m.sounds[0]
      const audio = sound ? ['-map', `0:${sound.index}`, ...soundArgs('aac', 2, 'a:0')] : ['-an']
      const g = o.region
      const [w, h] = g ? [Math.max(2, Math.floor((g.w * v.width) / 2) * 2), Math.max(2, Math.floor((g.h * v.height) / 2) * 2)] : [Math.floor(v.width / 2) * 2, Math.floor(v.height / 2) * 2]
      const [x, y] = g ? [Math.min(v.width - w, Math.round(g.x * v.width)), Math.min(v.height - h, Math.round(g.y * v.height))] : [0, 0]
      await ctx.output({ name: `Recording ${stamp(o.at)}`, ext: 'mp4' }, async (temp) => {
        // A whole screen is already H.264 at a steady size. Windows can change size, and regions need cutting.
        if (o.kind === 'screen' && !g && v.codec === 'h264' && /^yuvj?420p$/.test(v.pixels) && w === v.width && h === v.height) {
          return encode(ctx, ['-i', whole, '-map', `0:${v.index}`, '-c:v', 'copy', ...audio, ...wrap('mp4'), temp], m.duration, (f) => ctx.progress(f, 'Saving the recording'))
        }
        await encodeWith(ctx, 'h264', o.card, (e) => ['-i', whole, '-map', `0:${v.index}`, '-vf', [`scale=${v.width}:${v.height}`, `crop=${w}:${h}:${x}:${y}`, 'setsar=1', `fps=${o.fps}`, e.format(false)].join(','), ...e.args(o.quality), ...audio, ...wrap('mp4'), temp], m.duration, (f, note) => ctx.progress(f, note))
      })
    } finally {
      await rm(whole, { force: true })
    }
  }
})
