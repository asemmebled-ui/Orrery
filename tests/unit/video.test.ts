import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { VideoInfo } from '../../src/shared/video'
import { formatTime, parseTime } from '../../src/shared/time'
import compress from '../../src/tools/video-compress/backend'
import { plan } from '../../src/tools/video-compress/plan'
import trimmer from '../../src/tools/video-trimmer/backend'
import { openAt } from '../../src/worker/ffmpeg'
import { ask, hash, runIn, tool } from './helpers'

let dir = ''
const at = (n: string): string => join(dir, n)
interface About { format: { duration: string }; streams: { codec_type: string; codec_name: string; width?: number; height?: number; color_transfer?: string }[] }
const about = async (p: string): Promise<About> => JSON.parse(await tool('ffmpeg/ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p])) as About
const picture = (a: About) => a.streams.find((s) => s.codec_type === 'video')!
/** A tiny grey version of the picture at one moment, to compare content. */
async function look(file: string, time: number): Promise<Buffer> {
  const to = at(`look-${Math.random()}.png`)
  await tool('ffmpeg/ffmpeg', ['-v', 'error', ...openAt(file, time), '-frames:v', '1', '-y', to])
  return sharp(to).resize(64, 36, { fit: 'fill' }).removeAlpha().raw().toBuffer()
}
const difference = (a: Buffer, b: Buffer): number => a.reduce((n, v, i) => n + Math.abs(v - b[i]!), 0) / a.length
/** How far a picture is from the source at that moment, allowing for the frames right beside it. */
const miss = async (made: string, t: number, source: string, at: number): Promise<number> => {
  const got = await look(made, t)
  return Math.min(...(await Promise.all([-2, -1, 0, 1].map((n) => look(source, Math.max(0, at + n / 30))))).map((b) => difference(got, b)))
}
const make = (name: string, args: string[]): Promise<string> => tool('ffmpeg/ffmpeg', ['-v', 'error', ...args, '-y', at(name)])
const source = (seconds: number, size = '640x360'): string[] => ['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=440:d=${seconds}`]

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery video 日本語 🎬 '))
  await Promise.all([
    make('港の clip 🎬.mp4', [...source(12), '-c:v', 'libx264', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', '-c:a', 'aac']),
    make('web.webm', [...source(4), '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-g', '30', '-c:a', 'libopus']),
    make('old.avi', [...source(4), '-c:v', 'mpeg4', '-g', '15', '-c:a', 'libmp3lame']),
    make('offset.ts', [...source(6), '-c:v', 'libx264', '-g', '30', '-c:a', 'aac', '-output_ts_offset', '100']),
    make('silent.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=60:d=5', '-c:v', 'libx264', '-crf', '14']),
    make('noisy.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=12,noise=alls=30:allf=t', '-f', 'lavfi', '-i', 'sine=d=12', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac']),
    make('hdr.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=4', '-vf', 'format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc', '-c:v', 'libx265', '-x265-params', 'log-level=error']),
    make('sound only.mp4', ['-f', 'lavfi', '-i', 'sine=d=3', '-c:a', 'aac'])
  ])
  await make('phone.mp4', ['-display_rotation', '90', '-i', at('港の clip 🎬.mp4'), '-c', 'copy'])
  await Promise.all([writeFile(at('cut.mp4'), (await readFile(at('港の clip 🎬.mp4'))).subarray(0, 20_000)), writeFile(at('text.mp4'), 'not a video')])
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('times', () => {
  it('read and write the same way', () => {
    expect([90, 3725.5, 0, 59.9996].map((t) => formatTime(t))).toEqual(['1:30.000', '1:02:05.500', '0:00.000', '1:00.000'])
    expect(['90', '1:30', '1:02:05.5', ' 0:07,25 ', '1:75', 'abc', '', '1:2:3:4'].map(parseTime)).toEqual([90, 90, 3725.5, 7.25, null, null, null, null])
  })
})

describe('trimmer', () => {
  const src = (): string => at('港の clip 🎬.mp4')
  it('exact mode begins on the chosen picture and lasts exactly as long', async () => {
    const before = await hash(src())
    const r = await runIn(dir, trimmer, [src()], { start: 3.5, end: 7.1, mode: 'exact' }, 'exact')
    expect(r.end).toMatchObject({ type: 'done', data: { start: 3.5, end: 7.1 } })
    expect(r.made).toEqual(['港の clip 🎬-0.04-0.07.mp4'])
    const a = await about(r.outputs[0]!)
    expect(Number(a.format.duration)).toBeCloseTo(3.6, 1)
    expect(a.streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
    expect(difference(await look(r.outputs[0]!, 0), await look(src(), 3.5))).toBeLessThan(3)
    expect(difference(await look(r.outputs[0]!, 3.4), await look(src(), 6.9))).toBeLessThan(3)
    expect(await hash(src())).toBe(before)
  })
  it('fast mode copies without re-encoding, from the point it says it will', async () => {
    expect((await ask(dir, trimmer, 'key', { path: src(), at: 5.3 })).data).toBeCloseTo(4, 2)
    expect((await ask(dir, trimmer, 'key', { path: src(), at: 6 })).data).toBeCloseTo(6, 2)
    // This one's clock starts at 100 seconds, and it has no index.
    expect((await ask(dir, trimmer, 'key', { path: at('offset.ts'), at: 3.5 })).data).toBeCloseTo(3.02, 1)
    const r = await runIn(dir, trimmer, [src()], { start: 5.3, end: 9, mode: 'fast' }, 'fast')
    expect(r.end).toMatchObject({ type: 'done' })
    const a = await about(r.outputs[0]!)
    expect(Number(a.format.duration)).toBeGreaterThan(4.9)
    expect(Number(a.format.duration)).toBeLessThan(5.2)
    expect(await miss(r.outputs[0]!, 0, src(), 4)).toBeLessThan(0.5)
    expect(await miss(r.outputs[0]!, 3, src(), 7)).toBeLessThan(0.5)
  })
  it.each([['web.webm', 'fast', 'webm', 'vp9'], ['web.webm', 'exact', 'mp4', 'h264'], ['old.avi', 'fast', 'avi', 'mpeg4'], ['offset.ts', 'fast', 'ts', 'h264'], ['offset.ts', 'exact', 'mp4', 'h264']] as const)('%s, %s', async (name, mode, ext, codec) => {
    const r = await runIn(dir, trimmer, [at(name)], { start: 1, end: 3, mode }, `kinds-${name}-${mode}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made[0]).toMatch(new RegExp(`\\.${ext}$`))
    const a = await about(r.outputs[0]!)
    expect(picture(a).codec_name).toBe(codec)
    // A fast cut may start early, but it must say so and match what it says.
    const from = (r.end as { data: { start: number } }).data.start
    expect(from).toBeLessThanOrEqual(1.001)
    expect(from).toBeGreaterThan(mode === 'exact' ? 0.999 : name === 'offset.ts' ? 0.01 : 0.4)
    expect(Math.abs(Number(a.format.duration) - (3 - from))).toBeLessThan(0.2)
    expect(await miss(r.outputs[0]!, 0.5, at(name), from + 0.5)).toBeLessThan(4)
  })
  it('keeps phone videos upright', async () => {
    expect((await ask(dir, trimmer, 'probe', { path: at('phone.mp4') })).data).toMatchObject({ width: 360, height: 640 })
    const r = await runIn(dir, trimmer, [at('phone.mp4')], { start: 0, end: 2, mode: 'exact' }, 'phone')
    expect(picture(await about(r.outputs[0]!))).toMatchObject({ width: 360, height: 640 })
  })
  it('makes timeline pictures and single frames', async () => {
    const strip = await ask(dir, trimmer, 'strip', { path: src(), count: 6 })
    expect(strip.files).toHaveLength(6)
    expect((await sharp(strip.files[0]).metadata()).height).toBe(90)
    expect((await ask(dir, trimmer, 'frame', { path: at('old.avi'), at: 2 })).files).toHaveLength(1)
  })
  it('explains files it cannot use', async () => {
    const o = { start: 0, end: 1, mode: 'fast' }
    for (const [name, message] of [['text.mp4', 'This video could not be read.'], ['cut.mp4', 'This video could not be read.'], ['sound only.mp4', 'There is no video in this file.'], ['gone.mp4', 'The file is no longer there.']] as const) {
      const r = await runIn(dir, trimmer, [at(name)], o, 'bad')
      expect(r.end, name).toMatchObject({ type: 'failed', message })
      expect(r.made).toEqual([])
    }
    expect((await runIn(dir, trimmer, [src()], { start: 50, end: 60, mode: 'fast' }, 'bad')).end).toMatchObject({ message: 'The start is past the end of this video.' })
    expect((await runIn(dir, trimmer, [src()], { start: 5, end: 4, mode: 'fast' }, 'bad')).end.type).toBe('failed')
  })
})

describe('compress to size', () => {
  const info: VideoInfo = { duration: 60, width: 1920, height: 1080, fps: 60, videoCodec: 'h264', audioCodec: 'aac', size: 200e6, hdr: false }
  it('plans a sensible picture for the space', () => {
    const small = plan(info, { target: 10, res: null })!
    expect(small.height).toBeLessThan(1080)
    expect(((small.videoK + small.audioK) * 1000 * 60) / 8).toBeLessThan(10e6)
    expect(plan(info, { target: 150, res: null })).toMatchObject({ width: 1920, height: 1080, fps: 60, quality: 'Very good' })
    expect(plan({ ...info, duration: 7200 }, { target: 10, res: null })).toBeNull()
    expect(plan({ ...info, width: 1080, height: 1920 }, { target: 10, res: 480 })).toMatchObject({ width: 480, height: 854 })
    expect(plan({ ...info, width: 640, height: 360 }, { target: 100, res: 1080 })).toMatchObject({ width: 640, height: 360 })
  })
  it.each([1, 2, 5])('fits a noisy clip under %s MB and uses most of the space', async (target) => {
    const before = await hash(at('noisy.mp4'))
    const r = await runIn(dir, compress, [at('noisy.mp4')], { target, res: null }, `to${target}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual([`noisy-${target}MB.mp4`])
    const { size } = await stat(r.outputs[0]!)
    expect(size).toBeLessThanOrEqual(target * 1e6)
    expect(size).toBeGreaterThan(target * 1e6 * 0.8)
    const a = await about(r.outputs[0]!)
    expect(Number(a.format.duration)).toBeCloseTo(12, 0)
    expect(a.streams.map((s) => s.codec_name)).toEqual(['h264', 'aac'])
    expect(await hash(at('noisy.mp4'))).toBe(before)
  }, 60_000)
  it('handles silent and HDR videos', async () => {
    const silent = await runIn(dir, compress, [at('silent.mp4')], { target: 0.5, res: 360 }, 'silent')
    expect((await about(silent.outputs[0]!)).streams).toMatchObject([{ codec_type: 'video', width: 640, height: 360 }])
    expect((await ask(dir, trimmer, 'probe', { path: at('hdr.mp4') })).data).toMatchObject({ hdr: true })
    const hdr = await runIn(dir, trimmer, [at('hdr.mp4')], { start: 0, end: 2, mode: 'exact' }, 'hdr')
    expect(hdr.end).toMatchObject({ type: 'done' })
    expect(picture(await about(hdr.outputs[0]!))).toMatchObject({ codec_name: 'h264', color_transfer: 'bt709' })
  }, 60_000)
  it('says when there is nothing to do or no way to do it', async () => {
    expect((await runIn(dir, compress, [at('web.webm')], { target: 50, res: null }, 'no')).end).toMatchObject({ message: 'This video is already under 50 MB.' })
    expect((await runIn(dir, compress, [at('text.mp4')], { target: 10, res: null }, 'no')).end).toMatchObject({ message: 'This video could not be read.' })
  })
  it('stops midway and leaves nothing behind', async () => {
    const stop = new AbortController()
    const running = runIn(dir, compress, [at('noisy.mp4')], { target: 3, res: null }, 'stopped', stop.signal)
    setTimeout(() => stop.abort(new Error('Cancelled')), 1500)
    const r = await running
    expect(r.end.type).toBe('cancelled')
    expect(r.sent.some((m) => m.type === 'progress' && (m.fraction ?? 0) > 0)).toBe(true)
    expect(r.made).toEqual([])
  })
})
