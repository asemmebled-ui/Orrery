import { rm, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import converter from '../../src/tools/audio-converter/backend'
import normaliser from '../../src/tools/volume-normaliser/backend'
import { plan, type Loudness } from '../../src/tools/volume-normaliser/options'
import { about, kinds, kit, seconds } from './media-kit'
import { ask, runIn } from './helpers'

const { dir, at, make, wave } = kit('media sound')
beforeAll(async () => {
  await sharp({ create: { width: 200, height: 200, channels: 3, background: '#c98a32' } }).jpeg().toFile(at('art.jpg'))
  await Promise.all([
    make('quiet talk.wav', ['-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.03:d=12:seed=4', '-ar', '44100']),
    // A steady murmur with short loud knocks, so turning it up would clip.
    make('spiky.flac', ['-f', 'lavfi', '-i', "aevalsrc='0.02*sin(2*PI*300*t)+0.75*lt(mod(t,2),0.01)*sin(2*PI*900*t)':d=14:s=48000"]),
    make('speech.wav', ['-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.12:d=20:seed=2', '-af', "volume='if(lt(mod(t,3),0.15),6,if(lt(mod(t,3),1.6),1,0.25))':eval=frame"]),
    make('silence.wav', ['-f', 'lavfi', '-i', 'anullsrc=d=3']),
    // One click at exactly three seconds.
    make('click.wav', ['-f', 'lavfi', '-i', "aevalsrc='0.9*between(t,3,3.005)':d=50:s=44100"]),
    make('deep.flac', ['-f', 'lavfi', '-i', 'sine=440:r=96000:d=3', '-sample_fmt', 's32', '-c:a', 'flac']),
    make('clip.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:d=8', '-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.03:d=8', '-c:v', 'libx264', '-c:a', 'aac'])
  ])
  await make('曲 song 🎵.mp3', ['-f', 'lavfi', '-i', 'sine=440:d=6', '-i', at('art.jpg'), '-map', '0', '-map', '1', '-c:a', 'libmp3lame', '-c:v', 'copy', '-b:a', '192k', '-id3v2_version', '3', '-metadata', 'title=港の歌', '-disposition:v', 'attached_pic'])
  await writeFile(at('broken.mp3'), 'no')
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

describe('audio converter', () => {
  const o = { to: 'mp3', rate: 192, cut: null, fadeIn: 0, fadeOut: 0, mono: false }
  it.each([['mp3', 'mp3'], ['m4a', 'aac'], ['wav', 'pcm_s16le'], ['flac', 'flac'], ['ogg', 'vorbis'], ['opus', 'opus']] as const)('makes %s, with its name and art', async (to, codec) => {
    const r = await runIn(dir, converter, [at('曲 song 🎵.mp3')], { ...o, to }, `to-${to}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual([to === 'mp3' ? '曲 song 🎵-converted.mp3' : `曲 song 🎵.${to}`])
    const a = await about(r.outputs[0]!)
    expect(kinds(a)).toEqual(['mp3', 'm4a', 'flac'].includes(to) ? [codec, 'mjpeg'] : [codec])
    expect(Math.abs(seconds(a) - 6)).toBeLessThan(0.1)
    expect(a.format.tags?.['title'] ?? a.streams[0]!.tags?.['title']).toBe('港の歌')
  })
  it('keeps 24-bit sound, and fits what each format allows', async () => {
    expect((await about((await runIn(dir, converter, [at('deep.flac')], { ...o, to: 'wav' }, 'deep')).outputs[0]!)).streams[0]).toMatchObject({ codec_name: 'pcm_s24le', sample_rate: '96000' })
    expect((await about((await runIn(dir, converter, [at('deep.flac')], { ...o, rate: 320, mono: true }, 'low')).outputs[0]!)).streams[0]).toMatchObject({ sample_rate: '48000', channels: 1 })
  })
  it.each([['wav', 2.5], ['mp3', 2.5], ['flac', 2.5]] as const)('cuts %s exactly where asked', async (to, start) => {
    const r = await runIn(dir, converter, [at('click.wav')], { ...o, to, cut: { start, end: 4.5 } }, `cut-${to}`)
    expect(Math.abs(seconds(await about(r.outputs[0]!)) - 2)).toBeLessThan(0.06)
    const w = await wave(r.outputs[0]!)
    expect(w.findIndex((v) => Math.abs(v) > 0.3) / 8000).toBeCloseTo(0.5, 1)
  })
  it('cuts exactly far into a long file, and fades', async () => {
    const late = await runIn(dir, converter, [at('click.wav')], { ...o, to: 'wav', cut: { start: 40, end: 45 } }, 'late')
    expect(seconds(await about(late.outputs[0]!))).toBeCloseTo(5, 2)
    const r = await runIn(dir, converter, [at('曲 song 🎵.mp3')], { ...o, to: 'wav', fadeIn: 1, fadeOut: 2 }, 'fade')
    const w = await wave(r.outputs[0]!)
    const loud = (a: number, b: number): number => Math.max(...w.subarray(a * 8000, b * 8000))
    expect([loud(0, 0.1) < 0.02, loud(2, 3) > 0.1, loud(5.9, 5.98) < 0.02]).toEqual([true, true, true])
  })
  it('draws a true waveform, batches, and names a broken file', async () => {
    const p = (await ask(dir, converter, 'wave', { path: at('click.wav'), points: 1000 })).data as number[]
    expect(p).toHaveLength(1000)
    expect(p.findIndex((v) => v > 0.5)).toBe(60)
    expect(p.filter((v) => v > 0.1).length).toBeLessThan(4)
    const r = await runIn(dir, converter, [at('broken.mp3'), at('quiet talk.wav'), at('deep.flac')], { ...o, to: 'opus' }, 'batch')
    expect(r.made.sort()).toEqual(['deep.opus', 'quiet talk.opus'])
    expect(r.sent.filter((m) => m.type === 'warning')).toHaveLength(1)
  })
})

describe('volume normaliser', () => {
  const o = { target: -16, peak: -1 }
  const level = async (path: string): Promise<Loudness> => (await ask(dir, normaliser, 'measure', { path })).data
  it('brings quiet sound to the level by turning it up only', async () => {
    const before = await level(at('quiet talk.wav'))
    expect(plan(before, o).squeeze).toBe(false)
    const r = await runIn(dir, normaliser, [at('quiet talk.wav')], o, 'quiet')
    expect(r.made).toEqual(['quiet talk-level.wav'])
    const after = await level(r.outputs[0]!)
    expect(after.loudness).toBeCloseTo(-16, 0)
    expect(after.peak).toBeLessThanOrEqual(-0.9)
    expect((await about(r.outputs[0]!)).streams[0]).toMatchObject({ codec_name: 'pcm_s16le', sample_rate: '44100' })
  })
  it('holds back peaks that would clip', async () => {
    expect(plan(await level(at('speech.wav')), o).squeeze).toBe(true)
    const talk = await level((await runIn(dir, normaliser, [at('speech.wav')], o, 'speech')).outputs[0]!)
    expect([Math.abs(talk.loudness - -16) < 0.6, talk.peak <= -0.9]).toEqual([true, true])
    const r = await runIn(dir, normaliser, [at('spiky.flac')], o, 'spiky')
    const after = await level(r.outputs[0]!)
    expect(after.peak).toBeLessThanOrEqual(-0.9)
    // Almost nothing but knocks. It cannot get all the way without sounding crushed, and stops short.
    expect(Math.abs(after.loudness - -16)).toBeLessThan(4)
    expect((await about(r.outputs[0]!)).streams[0]!.sample_rate).toBe('48000')
  })
  it('does the sound of a video and keeps tags and art, and refuses silence', async () => {
    const r = await runIn(dir, normaliser, [at('clip.mp4'), at('曲 song 🎵.mp3'), at('silence.wav')], o, 'several')
    expect(r.made.sort()).toEqual(['clip-level.mp4', '曲 song 🎵-level.mp3'])
    expect(kinds(await about(r.outputs.find((p) => p.endsWith('.mp4'))!))).toEqual(['h264', 'aac'])
    const song = await about(r.outputs.find((p) => p.endsWith('.mp3'))!)
    expect([kinds(song), song.format.tags?.['title']]).toEqual([['mp3', 'mjpeg'], '港の歌'])
    for (const p of r.outputs) expect(Math.abs((await level(p)).loudness - -16)).toBeLessThan(1)
    expect(r.sent.filter((m) => m.type === 'warning')).toMatchObject([{ file: 'silence.wav', message: expect.stringContaining('silent') as string }])
  })
})
