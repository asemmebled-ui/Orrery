import { rm, stat, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Media } from '../../src/shared/media'
import gif from '../../src/tools/gif-maker/backend'
import transform from '../../src/tools/video-transform/backend'
import { PLAIN, resultSize } from '../../src/tools/video-transform/options'
import convert from '../../src/tools/video-converter/backend'
import { about, kinds, kit, near, pitch, seconds } from './media-kit'
import { ask, runIn } from './helpers'

const { dir, at, make, frame, wave } = kit('media video')
const [RED, GREEN, BLUE, WHITE] = [[254, 0, 0], [0, 128, 0], [0, 0, 254], [255, 255, 255]] as [number[], number[], number[], number[]]
/** Four quarters of different colours, so any turn, flip or crop shows. */
const QUARTERS = 'color=red:s=640x360:r=30:d=4,drawbox=x=320:y=0:w=320:h=180:c=green:t=fill,drawbox=x=0:y=180:w=320:h=180:c=blue:t=fill,drawbox=x=320:y=180:w=320:h=180:c=white:t=fill'
const four = async (file: string, t = 1): Promise<number[][]> => { const f = await frame(file, t); return [f.at(0.2, 0.2), f.at(0.8, 0.2), f.at(0.2, 0.8), f.at(0.8, 0.8)] }
const same = (got: number[][], want: number[][]): boolean => got.every((g, i) => near(g, want[i]!, 40))

beforeAll(async () => {
  await writeFile(at('words.srt'), '1\n00:00:01,000 --> 00:00:02,000\nHello 港\n')
  await Promise.all([
    make('四 corners 🎬.mp4', ['-f', 'lavfi', '-i', QUARTERS, '-f', 'lavfi', '-i', 'sine=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
    make('moving.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8', '-c:v', 'libx264']), make('moving.ts', ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8', '-c:v', 'libx264']),
    make('web.webm', ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus']),
    make('old.avi', ['-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=25:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'mpeg4', '-bf', '2', '-c:a', 'libmp3lame']),
    make('rich.mkv', ['-f', 'lavfi', '-i', 'testsrc2=s=321x181:r=24:d=3', '-f', 'lavfi', '-i', 'sine=d=3', '-f', 'lavfi', '-i', 'anoisesrc=d=3:c=pink', '-i', at('words.srt'), '-map', '0', '-map', '1', '-map', '2', '-map', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', '-c:a:0', 'flac', '-c:a:1', 'aac', '-ac:a:1', '6', '-c:s', 'srt', '-metadata:s:a:1', 'language=jpn']),
    make('hdr.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-vf', 'format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc', '-c:v', 'libx265', '-x265-params', 'log-level=error', '-tag:v', 'hvc1'])
  ])
  await make('phone.mp4', ['-display_rotation', '-90', '-i', at('四 corners 🎬.mp4'), '-c', 'copy'])
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

describe('video converter', () => {
  const o = { to: 'mp4', again: false, codec: 'h264', quality: 'good', card: false }
  it('copies what fits, without touching the picture', async () => {
    const r = await runIn(dir, convert, [at('四 corners 🎬.mp4')], { ...o, to: 'mkv' }, 'copy')
    expect(r.made).toEqual(['四 corners 🎬.mkv'])
    expect(kinds(await about(r.outputs[0]!))).toEqual(['h264', 'aac'])
    expect((await frame(r.outputs[0]!, 1)).data.equals((await frame(at('四 corners 🎬.mp4'), 1)).data)).toBe(true)
    const old = await runIn(dir, convert, [at('old.avi')], o, 'old')
    expect(kinds(await about(old.outputs[0]!))).toEqual(['mpeg4', 'mp3'])
    expect(seconds(await about(old.outputs[0]!))).toBeCloseTo(2, 0)
  }, 60_000)
  it('encodes what does not fit, in every direction', async () => {
    const [up, down] = await Promise.all([runIn(dir, convert, [at('web.webm')], o, 'up'), runIn(dir, convert, [at('四 corners 🎬.mp4')], { ...o, to: 'webm' }, 'down')])
    expect(kinds(await about(up.outputs[0]!))).toEqual(['h264', 'aac'])
    const web = await about(down.outputs[0]!)
    expect(kinds(web)).toEqual(['vp9', 'opus'])
    expect(seconds(web)).toBeCloseTo(4, 0)
    expect(same(await four(down.outputs[0]!), [RED, GREEN, BLUE, WHITE])).toBe(true)
  }, 60_000)
  it('keeps every sound track and subtitle, and repairs odd sizes and colours', async () => {
    const r = await runIn(dir, convert, [at('rich.mkv')], o, 'rich')
    expect(r.end).toMatchObject({ type: 'done' })
    const a = await about(r.outputs[0]!)
    expect(kinds(a)).toEqual(['h264', 'aac', 'aac', 'mov_text'])
    expect(a.streams[0]).toMatchObject({ width: 320, height: 180, pix_fmt: 'yuv420p' })
    expect(a.streams[2]).toMatchObject({ channels: 6, tags: { language: 'jpn' } })
    const w = await runIn(dir, convert, [at('rich.mkv')], { ...o, to: 'webm' }, 'rich web')
    expect(kinds(await about(w.outputs[0]!))).toEqual(['vp9', 'opus', 'opus', 'webvtt'])
  }, 60_000)
  it('keeps HDR in H.265, and brings it down for H.264', async () => {
    const [deep, flat] = await Promise.all([runIn(dir, convert, [at('hdr.mp4')], { ...o, again: true, codec: 'hevc' }, 'deep'), runIn(dir, convert, [at('hdr.mp4')], { ...o, again: true }, 'flat')])
    expect((await about(deep.outputs[0]!)).streams[0]).toMatchObject({ codec_name: 'hevc', codec_tag_string: 'hvc1', pix_fmt: 'yuv420p10le', color_transfer: 'arib-std-b67' })
    expect((await about(flat.outputs[0]!)).streams[0]).toMatchObject({ codec_name: 'h264', pix_fmt: 'yuv420p', color_transfer: 'bt709' })
  }, 60_000)
  it('uses the graphics card when there is one, and says so', async () => {
    const card = (await ask(dir, convert, 'card', {})).data as string | null
    const r = await runIn(dir, convert, [at('四 corners 🎬.mp4')], { ...o, again: true, card: true }, 'card')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.sent.some((m) => m.type === 'progress' && /graphics card/.test(m.note ?? ''))).toBe(card !== null)
    expect(same(await four(r.outputs[0]!), [RED, GREEN, BLUE, WHITE])).toBe(true)
    expect(r.made).toEqual(['四 corners 🎬-converted.mp4'])
  }, 60_000)
})

describe('GIF maker', () => {
  const o = { start: 1, end: 3, width: 320, fps: 12.5, crop: null, mix: 'pattern', loop: true }
  it('makes the chosen part, size and speed', async () => {
    const r = await runIn(dir, gif, [at('四 corners 🎬.mp4')], o, 'gif')
    expect(r.end).toMatchObject({ type: 'done' })
    const a = await about(r.outputs[0]!)
    expect(a.streams[0]).toMatchObject({ codec_name: 'gif', width: 320, height: 180, avg_frame_rate: '25/2' })
    expect(seconds(a)).toBeCloseTo(2, 1)
    expect(same(await four(r.outputs[0]!), [RED, GREEN, BLUE, WHITE])).toBe(true)
  }, 30_000)
  it('stops where asked when the picture keeps moving, in files without an index too', async () => {
    for (const name of ['moving.mp4', 'moving.ts']) {
      const r = await runIn(dir, gif, [at(name)], { ...o, start: 2, end: 3.6 }, `moving ${name}`)
      expect(seconds(await about(r.outputs[0]!)), name).toBeCloseTo(1.6, 1)
      // The first picture is the one at two seconds.
      const sizeOf = async (f: string, t: number): Promise<Buffer> => sharp((await frame(f, t)).data, { raw: { ...(({ width, height }) => ({ width, height }))(await frame(f, t)), channels: 3 } }).resize(64, 36).raw().toBuffer()
      const [first, want] = await Promise.all([sizeOf(r.outputs[0]!, 0), sizeOf(at('moving.mp4'), 2)])
      expect(first.reduce((n, v, i) => n + Math.abs(v - want[i]!), 0) / first.length, name).toBeLessThan(8)
    }
  }, 30_000)
  it('crops, and shows a true sample with a fair guess of the size', async () => {
    const crop = { left: 320, top: 0, width: 320, height: 180 }
    const r = await runIn(dir, gif, [at('四 corners 🎬.mp4')], { ...o, crop, width: 160 }, 'crop')
    expect(same(await four(r.outputs[0]!), [GREEN, GREEN, GREEN, GREEN])).toBe(true)
    const long = { ...o, start: 0, end: 4 }
    const s = await ask(dir, gif, 'sample', { path: at('四 corners 🎬.mp4'), ...long })
    const d = s.data as { size: number; whole: boolean; guess: number }
    expect(d.whole).toBe(false)
    const real = (await stat((await runIn(dir, gif, [at('四 corners 🎬.mp4')], long, 'long')).outputs[0]!)).size
    expect(d.guess / real).toBeGreaterThan(0.6)
    expect(d.guess / real).toBeLessThan(1.7)
    expect((await runIn(dir, gif, [at('四 corners 🎬.mp4')], { ...o, start: 9, end: 10 }, 'no')).end).toMatchObject({ message: 'The start is past the end of this video.' })
  }, 60_000)
})

describe('crop, rotate, speed', () => {
  const run = async (o: object, name: string, file = '四 corners 🎬.mp4') => {
    const r = await runIn(dir, transform, [at(file)], { ...PLAIN, card: false, ...o }, `t-${name}`)
    expect(r.end, name).toMatchObject({ type: 'done' })
    return r.outputs[0]!
  }
  it('turns and mirrors the right way', async () => {
    expect(same(await four(await run({ turn: 1 }, 'right')), [BLUE, RED, WHITE, GREEN])).toBe(true)
    expect(same(await four(await run({ turn: 3 }, 'left')), [GREEN, WHITE, RED, BLUE])).toBe(true)
    expect(same(await four(await run({ turn: 2 }, 'round')), [WHITE, BLUE, GREEN, RED])).toBe(true)
    expect(same(await four(await run({ mirror: true, turn: 1 }, 'both')), [WHITE, GREEN, BLUE, RED])).toBe(true)
    // A phone video already carries a turn of its own.
    const shown = await four(at('phone.mp4'))
    expect(same(await four(await run({ flip: true }, 'phone', 'phone.mp4')), [shown[2]!, shown[3]!, shown[0]!, shown[1]!])).toBe(true)
  }, 90_000)
  it('crops after turning, and resizes', async () => {
    const o = { turn: 1 as const, crop: { left: 180, top: 0, width: 180, height: 320 }, res: 90 }
    const f = await run(o, 'crop')
    expect((await about(f)).streams[0]).toMatchObject({ width: 90, height: 160 })
    expect(resultSize({ width: 640, height: 360 }, { ...PLAIN, ...o })).toEqual({ width: 90, height: 160 })
    expect(same(await four(f), [RED, RED, RED, RED])).toBe(true)
  }, 60_000)
  it.each([[2, 2], [0.25, 16], [8, 0.5]])('plays %s times as fast, with the same pitch', async (speed, length) => {
    const f = await run({ speed }, `speed ${speed}`)
    const a = await about(f)
    expect(Math.abs(seconds(a) - length)).toBeLessThan(0.15)
    expect(a.streams[0]!.avg_frame_rate).toBe('30/1')
    const w = await wave(f)
    const [from, to] = [length * 0.3, length * 0.7]
    expect(pitch(w, 440, from, to)).toBeGreaterThan(4 * pitch(w, 440 * speed, from, to))
  }, 60_000)
  it('says when there is nothing to do, and reads the size as it is shown', async () => {
    expect((await runIn(dir, transform, [at('web.webm')], PLAIN, 'no')).end).toMatchObject({ message: 'There is nothing to change yet.' })
    expect(((await ask(dir, transform, 'media', { path: at('phone.mp4') })).data as Media).video).toMatchObject({ width: 360, height: 640 })
  })
})
