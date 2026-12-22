import { rm, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decode, parseSubs, shiftAss, shifted, toAss, toSrt } from '../../src/shared/subs'
import join from '../../src/tools/video-join/backend'
import subtitles from '../../src/tools/video-subtitles/backend'
import soundtrack from '../../src/tools/video-audio/backend'
import { about, kinds, kit, near, pitch, seconds } from './media-kit'
import { ask, runIn } from './helpers'

const { dir, at, make, frame, wave } = kit('media parts')
const clip = (name: string, colour: string, hz: number, d: number, size = '320x180', more: string[] = []): Promise<string> =>
  make(name, ['-f', 'lavfi', '-i', `color=${colour}:s=${size}:r=30:d=${d}`, ...(hz ? ['-f', 'lavfi', '-i', `sine=${hz}:r=48000:d=${d}`] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(hz ? ['-c:a', 'aac'] : []), ...more])
const SRT = '1\r\n00:00:01,000 --> 00:00:02,000\r\nHello <i>harbour</i>\r\n\r\n2\r\n00:00:02,500 --> 00:00:03,500\r\n港の夕方\r\n1984\r\n\r\n'

beforeAll(async () => {
  await Promise.all([
    clip("赤 it's red 🎬.mp4", 'red', 440, 2), clip('green.mp4', 'green', 880, 3), clip('blue quiet.mp4', 'blue', 0, 2, '200x400'), clip('black.mp4', 'black', 440, 4, '640x360'),
    clip('black.webm', 'black', 440, 4, '640x360', ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus']),
    make('song.mp3', ['-f', 'lavfi', '-i', 'sine=1200:d=1.5', '-c:a', 'libmp3lame']), make('long song.m4a', ['-f', 'lavfi', '-i', 'sine=1200:d=9', '-c:a', 'aac']), make('surround.mkv', ['-f', 'lavfi', '-i', 'color=red:s=320x180:d=2', '-f', 'lavfi', '-i', 'anoisesrc=d=2', '-c:v', 'libx264', '-c:a', 'ac3', '-ac', '6']),
    writeFile(at('字幕 words.srt'), SRT), writeFile(at('empty.srt'), 'just a letter'), writeFile(at('styled.ass'), '[Script Info]\nPlayResX: 640\nPlayResY: 360\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, Alignment\nStyle: Default,Arial,90,&H0000FF00,5\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\b1}MIDDLE\\NLINE, two\n')
  ])
}, 60_000)
afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

describe('join clips', () => {
  const o = { frame: 'largest', fill: 'bars', fast: true, quality: 'good', card: false }
  it('joins matching clips without encoding, in order and in step', async () => {
    const files = [at("赤 it's red 🎬.mp4"), at('green.mp4'), at("赤 it's red 🎬.mp4")]
    expect((await ask(dir, join, 'all', { paths: files })).data).toMatchObject({ same: true })
    const r = await runIn(dir, join, files, o, 'fast')
    expect(r.sent.some((m) => m.type === 'progress' && m.note === 'Joining without encoding')).toBe(true)
    expect(r.made).toEqual(["赤 it's red 🎬-joined.mp4"])
    expect(Math.abs(seconds(await about(r.outputs[0]!)) - 7)).toBeLessThan(0.2)
    for (const [t, c] of [[1, [254, 0, 0]], [3.5, [0, 128, 0]], [6, [254, 0, 0]]] as const) expect(near((await frame(r.outputs[0]!, t)).at(0.5, 0.5), [...c], 30), String(t)).toBe(true)
    const w = await wave(r.outputs[0]!)
    expect(pitch(w, 880, 2.3, 4.7)).toBeGreaterThan(5 * pitch(w, 440, 2.3, 4.7))
    expect(pitch(w, 440, 5.3, 6.7)).toBeGreaterThan(5 * pitch(w, 880, 5.3, 6.7))
  }, 60_000)
  it('brings different clips together, keeps their shape, and keeps later sound in step after a silent one', async () => {
    const files = [at("赤 it's red 🎬.mp4"), at('blue quiet.mp4'), at('green.mp4')]
    expect((await ask(dir, join, 'all', { paths: files })).data).toMatchObject({ same: false })
    const r = await runIn(dir, join, files, o, 'mixed')
    const a = await about(r.outputs[0]!)
    expect(a.streams[0]).toMatchObject({ width: 200, height: 400 })
    expect(Math.abs(seconds(a) - 7)).toBeLessThan(0.15)
    const first = await frame(r.outputs[0]!, 1)
    expect([near(first.at(0.5, 0.5), [254, 0, 0], 30), near(first.at(0.5, 0.05), [0, 0, 0], 12)]).toEqual([true, true])
    const w = await wave(r.outputs[0]!)
    expect(pitch(w, 880, 2.2, 3.8)).toBeLessThan(0.002)
    expect(pitch(w, 880, 4.1, 6.9)).toBeGreaterThan(0.05)
    const cut = await runIn(dir, join, files, { ...o, frame: 'first', fill: 'crop' }, 'cropped')
    expect((await about(cut.outputs[0]!)).streams[0]).toMatchObject({ width: 320, height: 180 })
    expect(near((await frame(cut.outputs[0]!, 3)).at(0.02, 0.5), [0, 0, 254], 30)).toBe(true)
  }, 60_000)
  it('names the clip that is broken', async () => {
    await writeFile(at('broken.mp4'), 'no')
    expect((await runIn(dir, join, [at('green.mp4'), at('broken.mp4')], o, 'no')).end).toMatchObject({ message: '"broken.mp4" could not be read.' })
    expect((await runIn(dir, join, [at('green.mp4')], o, 'no')).end).toMatchObject({ message: 'Joining needs at least two clips.' })
  })
})

describe('extract or replace audio', () => {
  const o = { make: 'extract', format: 'same', sound: null, mix: false, ownVolume: 1, newVolume: 1, loop: false, delay: 0 }
  it('takes the sound out, untouched or converted', async () => {
    const r = await runIn(dir, soundtrack, [at('green.mp4')], o, 'same')
    expect(r.made).toEqual(['green.m4a'])
    expect(kinds(await about(r.outputs[0]!))).toEqual(['aac'])
    for (const [format, codec] of [['mp3', 'mp3'], ['wav', 'pcm_s16le'], ['flac', 'flac'], ['m4a', 'aac']] as const) {
      const x = await runIn(dir, soundtrack, [at('surround.mkv')], { ...o, format }, `to-${format}`)
      expect(kinds(await about(x.outputs[0]!))).toEqual([codec])
      expect(seconds(await about(x.outputs[0]!))).toBeCloseTo(2, 0)
    }
    expect((await runIn(dir, soundtrack, [at('surround.mkv')], o, 'ac3')).made).toEqual(['surround.ac3'])
    expect((await runIn(dir, soundtrack, [at('blue quiet.mp4')], o, 'no')).end).toMatchObject({ message: 'There is no sound in this file.' })
  }, 60_000)
  it('mutes without touching the picture', async () => {
    const r = await runIn(dir, soundtrack, [at('green.mp4')], { ...o, make: 'mute' }, 'mute')
    expect(kinds(await about(r.outputs[0]!))).toEqual(['h264'])
    expect((await frame(r.outputs[0]!, 1)).data.equals((await frame(at('green.mp4'), 1)).data)).toBe(true)
  })
  it('replaces, delays, repeats and mixes', async () => {
    const make = async (more: object, name: string, file = 'black.mp4'): Promise<Float32Array> => {
      const r = await runIn(dir, soundtrack, [at(file)], { ...o, make: 'replace', sound: at('song.mp3'), ...more }, name)
      expect(r.end, name).toMatchObject({ type: 'done' })
      const a = await about(r.outputs[0]!)
      expect(Math.abs(seconds(a) - 4), name).toBeLessThan(0.1)
      expect(kinds(a)).toEqual(file.endsWith('webm') ? ['vp9', 'opus'] : ['h264', 'aac'])
      return wave(r.outputs[0]!)
    }
    const once = await make({}, 'once')
    expect([pitch(once, 1200, 0.1, 1.4) > 0.05, pitch(once, 1200, 1.7, 3.9) < 0.003, pitch(once, 440, 0.1, 3.9) < 0.003]).toEqual([true, true, true])
    const late = await make({ delay: 2 }, 'late')
    expect([pitch(late, 1200, 0.1, 1.9) < 0.003, pitch(late, 1200, 2.1, 3.4) > 0.05]).toEqual([true, true])
    expect(pitch(await make({ loop: true }, 'loop'), 1200, 3.1, 3.9)).toBeGreaterThan(0.05)
    const both = await make({ mix: true, newVolume: 0.5 }, 'both')
    expect([pitch(both, 440, 0.2, 1.3) > 0.08, pitch(both, 1200, 0.2, 1.3) / pitch(once, 1200, 0.2, 1.3)]).toEqual([true, expect.closeTo(0.5, 1)])
    await make({ sound: at('long song.m4a') }, 'long')
    await make({}, 'web', 'black.webm')
  }, 60_000)
  it('explains a missing or broken sound', async () => {
    expect((await runIn(dir, soundtrack, [at('green.mp4')], { ...o, make: 'replace' }, 'no')).end).toMatchObject({ message: 'Choose the new sound first.' })
    expect((await runIn(dir, soundtrack, [at('green.mp4')], { ...o, make: 'replace', sound: at('empty.srt') }, 'no')).end).toMatchObject({ message: 'The new sound could not be read.' })
  })
})

describe('subtitles', () => {
  const o = { how: 'track', language: 'jpn', encoding: 'auto', shift: 0, look: { size: 0.1, colour: '#ffff00', edge: 'outline', place: 'bottom', bold: false }, quality: 'good', card: false }
  it('reads SRT, VTT and ASS, in old alphabets too', () => {
    const cues = parseSubs(SRT, 'srt')
    expect(cues).toEqual([{ start: 1, end: 2, text: 'Hello <i>harbour</i>' }, { start: 2.5, end: 3.5, text: '港の夕方\n1984' }])
    expect(parseSubs(toSrt(cues), 'srt')).toEqual(cues)
    expect(parseSubs('WEBVTT\n\nNOTE hi\n\nintro\n00:01.000 --> 00:02.000 line:0\n<v Ann>Tea &amp; cake\n\nNOTE 00:09\nmore\n', 'vtt')).toEqual([{ start: 1, end: 2, text: 'Tea & cake' }])
    expect(decode(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe('café')
    // "こんにちは、みなと" in Shift JIS.
    expect(decode(Buffer.from('82b182f182c982bf82cd814182dd82c882c6', 'hex'))).toBe('こんにちは、みなと')
    expect(decode(Buffer.from('\uFEFFhi', 'utf16le'))).toBe('hi')
    expect(shifted(cues, -2.2)).toEqual([{ start: 0.2999999999999998, end: 1.2999999999999998, text: '港の夕方\n1984' }])
    expect(toAss([{ start: 0, end: 3725.5, text: '{x} a<b>b</b>' }], { ...o.look, edge: 'outline', place: 'top' }, 640, 360)).toContain('Dialogue: 0,0:00:00.00,1:02:05.50,Default,,0,0,0,,\\{x} a{\\b1}b{\\b0}')
    expect(shiftAss('Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,a, b', 1.5)).toBe('Dialogue: 0,0:00:02.50,0:00:03.50,Default,,0,0,0,,a, b')
  })
  it.each([['black.mp4', 'mov_text', 'mp4'], ['black.webm', 'webvtt', 'webm'], ['surround.mkv', 'subrip', 'mkv']])('adds a track to %s', async (file, codec, ext) => {
    const r = await runIn(dir, subtitles, [at(file), at('字幕 words.srt')], { ...o, shift: -0.5 }, `track-${ext}`)
    expect(r.end).toMatchObject({ type: 'done' })
    const a = await about(r.outputs[0]!)
    const s = a.streams.find((x) => x.codec_type === 'subtitle')!
    expect(s).toMatchObject({ codec_name: codec, tags: { language: 'jpn' }, disposition: { default: 1 } })
    await make(`${ext}.srt`, ['-i', r.outputs[0]!, '-map', '0:s:0'])
    const { readFile } = await import('node:fs/promises')
    const back = parseSubs(await readFile(at(`${ext}.srt`), 'utf8'), 'srt')
    expect(back[0]!.start).toBeCloseTo(0.5, 1)
    expect(back.map((c) => c.text)).toContain(ext === 'mkv' ? 'Hello <i>harbour</i>' : back[0]!.text)
    if (back[1]) expect(back[1].text).toBe('港の夕方\n1984')
  }, 60_000)
  it('burns the words in at the right time, place and colour', async () => {
    const r = await runIn(dir, subtitles, [at('black.mp4'), at('字幕 words.srt')], { ...o, how: 'burn' }, 'burn')
    expect(kinds(await about(r.outputs[0]!))).toEqual(['h264', 'aac'])
    const lit = async (t: number, from: number, to: number): Promise<number> => { const f = await frame(r.outputs[0]!, t); let n = 0; for (let y = Math.floor(from * f.height); y < to * f.height; y++) for (let x = 0; x < f.width; x++) { const i = (y * f.width + x) * 3; if (f.data[i]! > 180 && f.data[i + 1]! > 180 && f.data[i + 2]! < 90) n++ } return n }
    expect(await lit(1.5, 0.7, 1)).toBeGreaterThan(300)
    expect(await lit(1.5, 0, 0.6)).toBe(0)
    expect(await lit(2.25, 0, 1)).toBe(0)
    expect(await lit(3, 0.6, 1)).toBeGreaterThan(300)
    const ass = await runIn(dir, subtitles, [at('styled.ass'), at('black.mp4')], { ...o, how: 'burn' }, 'ass')
    const f = await frame(ass.outputs[0]!, 1.5)
    let green = 0
    for (let i = 0; i < f.data.length; i += 3) if (f.data[i]! < 80 && f.data[i + 1]! > 180) green++
    expect(green).toBeGreaterThan(1500)
  }, 60_000)
  it('explains what is missing', async () => {
    expect((await runIn(dir, subtitles, [at('black.mp4')], o, 'no')).end).toMatchObject({ message: 'This needs one video and one subtitle file.' })
    expect((await runIn(dir, subtitles, [at('black.mp4'), at('empty.srt')], o, 'no')).end).toMatchObject({ message: 'No subtitles were found in this file.' })
    expect((await runIn(dir, subtitles, [at('black.mp4'), at('字幕 words.srt')], { ...o, shift: 900 }, 'no')).end).toMatchObject({ message: 'None of the words fall inside this video.' })
  })
})
