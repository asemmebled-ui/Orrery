import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Backend } from '../../src/shared/backend'
import audio from '../../src/tools/audio-converter/backend'
import collage from '../../src/tools/collage-maker/backend'
import gif from '../../src/tools/gif-maker/backend'
import icons from '../../src/tools/icon-maker/backend'
import adjust from '../../src/tools/image-adjust/backend'
import { PLAIN } from '../../src/tools/image-adjust/look'
import squeeze from '../../src/tools/image-compressor/backend'
import metadata from '../../src/tools/image-metadata/backend'
import redact from '../../src/tools/image-redact/backend'
import toText from '../../src/tools/image-to-text/backend'
import mark from '../../src/tools/image-watermark/backend'
import bind from '../../src/tools/images-to-pdf/backend'
import annotate from '../../src/tools/pdf-annotate/backend'
import compress from '../../src/tools/pdf-compress/backend'
import ocr from '../../src/tools/pdf-ocr/backend'
import organise from '../../src/tools/pdf-organiser/backend'
import protect from '../../src/tools/pdf-protect/backend'
import split from '../../src/tools/pdf-split/backend'
import toImages from '../../src/tools/pdf-to-images/backend'
import stamp from '../../src/tools/pdf-watermark/backend'
import soundtrack from '../../src/tools/video-audio/backend'
import recorder from '../../src/tools/screen-recorder/backend'
import convert from '../../src/tools/video-converter/backend'
import joinClips from '../../src/tools/video-join/backend'
import subtitles from '../../src/tools/video-subtitles/backend'
import transform from '../../src/tools/video-transform/backend'
import { PLAIN as STILL } from '../../src/tools/video-transform/options'
import level from '../../src/tools/volume-normaliser/backend'
import { NO_STAMP } from '../../src/tools/pdf-watermark/options'
import { makePdf } from '../make'
import { hash, runIn, tool } from './helpers'

// The promises every tool makes: originals stay as they were, a stop leaves nothing behind, and a wrong file is explained.
let dir = ''
const at = (n: string): string => join(dir, n)
const PDF = '星図 atlas 🔭.pdf'
const SCAN = 'scan 走査 📠.pdf'
const PIC = '写真 one 🌊.jpg'
const FILM = '映画 film 🎬.mp4'
const WORDS = '字幕 words.srt'
const SONG = '歌 song 🎵.wav'
const TWO = 'もう一枚 two.png'
const cases: [string, Backend, string[], object][] = [
  ['pdf-protect', protect as Backend, [PDF], { password: 'tide', owner: '', print: true, copy: true, edit: true }],
  ['pdf-split', split as Backend, [PDF], { mode: 'pages', pages: '1-2', each: true }],
  ['pdf-organiser', organise as Backend, [PDF], { pages: [{ file: 0, page: 2, turn: 90 }, { file: 0, page: 1, turn: 0 }] }],
  ['pdf-compress', compress as Backend, [SCAN], { level: 'balanced' }],
  ['pdf-to-images', toImages as Backend, [PDF], { format: 'png', dpi: 72, quality: 80, pages: '' }],
  ['pdf-watermark', stamp as Backend, [PDF], { ...NO_STAMP, numbers: { ...NO_STAMP.numbers, on: true } }],
  ['pdf-annotate', annotate as Backend, [PDF], { marks: [{ kind: 'pen', page: 1, colour: '#101010', width: 2, points: [[10, 10], [90, 90]] }], answers: {}, flatten: false }],
  ['pdf-ocr', ocr as Backend, [PDF], { make: 'both', again: true }],
  ['images-to-pdf', bind as Backend, [PIC, TWO], { paper: 'a4', way: 'auto', margin: 10, name: '' }],
  ['image-compressor', squeeze as Backend, [PIC], { by: 'quality', quality: 40, target: 100, format: 'same' }],
  ['image-adjust', adjust as Backend, [PIC], { ...PLAIN, brightness: 20 }],
  ['image-watermark', mark as Backend, [PIC], { kind: 'text', text: '港 Harbour', colour: '#ffffff', shadow: true, logo: null, size: 0.3, opacity: 1, angle: 0, spot: 'centre', margin: 0.05, repeat: false }],
  ['image-metadata', metadata as Backend, [PIC], { what: 'all' }],
  ['image-redact', redact as Backend, [PIC], { covers: [[{ x: 10, y: 10, w: 50, h: 50, style: 'solid', colour: '#101318' }]] }],
  ['collage-maker', collage as Backend, [PIC, TWO], { layout: 'row', shape: 'auto', columns: null, size: 1200, gap: 1, margin: 1, round: 0, background: '#ffffff', format: 'png', views: [] }],
  ['icon-maker', icons as Backend, [PIC], { make: 'web', sizes: [16, 32], fit: 'whole', trim: false, padding: 0, background: null, round: 0, site: '港', theme: '#14233c' }],
  ['image-to-text', toText as Backend, [PIC], { join: false }],
  ['video-converter', convert as Backend, [FILM], { to: 'mkv', again: false, codec: 'h264', quality: 'good', card: false }],
  ['gif-maker', gif as Backend, [FILM], { start: 0, end: 1, width: 160, fps: 10, crop: null, mix: 'pattern', loop: true }],
  ['video-transform', transform as Backend, [FILM], { ...STILL, turn: 1, card: false }],
  ['video-audio', soundtrack as Backend, [FILM], { make: 'extract', format: 'mp3', sound: null, mix: false, ownVolume: 1, newVolume: 1, loop: false, delay: 0 }],
  ['video-join', joinClips as Backend, [FILM, FILM], { frame: 'largest', fill: 'bars', fast: false, quality: 'small', card: false }],
  ['video-subtitles', subtitles as Backend, [FILM, WORDS], { how: 'burn', language: 'eng', encoding: 'auto', shift: 0, look: { size: 0.06, colour: '#ffffff', edge: 'outline', place: 'bottom', bold: false }, quality: 'small', card: false }],
  ['audio-converter', audio as Backend, [SONG], { to: 'mp3', rate: 192, cut: null, fadeIn: 0, fadeOut: 0, mono: false }],
  ['volume-normaliser', level as Backend, [SONG], { target: -16, peak: -1 }],
  ['screen-recorder', recorder as Backend, [FILM], { region: { x: 0.25, y: 0, w: 0.5, h: 0.5 }, kind: 'screen', fps: 30, quality: 'small', card: false, at: 1797900000000 }]
]

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery promises 約束 🤝 '))
  await makePdf(at(PDF), 'Star atlas', 3)
  const words = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#f2ead6"/><text x="80" y="300" font-family="Arial" font-size="60" fill="#111">The keeper wrote</text></svg>')
  await sharp(words).withExif({ IFD0: { Make: 'Orrery', Model: 'Test' } }).jpeg({ quality: 97 }).toFile(at(PIC))
  await sharp(words).resize(500).png().toFile(at(TWO))
  // Compress refuses a file it cannot make smaller, so it gets a large scan.
  const scan = await PDFDocument.create()
  const photo = await scan.embedJpg(await sharp({ create: { width: 1700, height: 2200, channels: 3, background: '#c8b48a', noise: { type: 'gaussian', mean: 128, sigma: 22 } } }).jpeg({ quality: 96 }).toBuffer())
  scan.addPage([612, 792]).drawImage(photo, { x: 0, y: 0, width: 612, height: 792 })
  await writeFile(at(SCAN), await scan.save())
  await tool('ffmpeg/ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', at(FILM)])
  await tool('ffmpeg/ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=0.05:d=5', at(SONG)])
  await writeFile(at(WORDS), '1\n00:00:00,500 --> 00:00:01,500\nHello\n')
  for (const ext of ['mp4', 'wav', 'srt']) await writeFile(at(`really text.${ext}`), 'Dear diary, this is only a letter.')
  await writeFile(at('really text.pdf'), 'Dear diary, this is only a letter.')
  await writeFile(at('really text.jpg'), 'Dear diary, this is only a letter.')
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe.each(cases)('%s', (id, backend, names, options) => {
  it('works, and leaves the originals as they were', async () => {
    const files = names.map(at)
    const before = await Promise.all(files.map(hash))
    const r = await runIn(dir, backend, files, options, `${id} 完成`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.outputs.length).toBeGreaterThan(0)
    expect(await Promise.all(files.map(hash))).toEqual(before)
  }, 60_000)
  it('leaves nothing behind when it is stopped while writing', async () => {
    const files = names.map(at)
    const before = await Promise.all(files.map(hash))
    const stop = new AbortController()
    let writing = false
    const r = await runIn(dir, backend, files, options, `${id} stopped`, stop.signal, (m) => { if (m.type === 'reserved') { writing = true; stop.abort(new Error('Cancelled')) } })
    expect(writing).toBe(true)
    expect(r.end).toMatchObject({ type: 'cancelled' })
    expect(await readdir(r.outputDir, { recursive: true })).toEqual([])
    expect(await Promise.all(files.map(hash))).toEqual(before)
  }, 60_000)
  it('explains a file that is not what its name says', async () => {
    const wrong = names.map((n) => at(`really text.${/\.(pdf|mp4|wav|srt)$/.exec(n)?.[1] ?? 'jpg'}`))
    const r = await runIn(dir, backend, wrong, options, `${id} wrong`)
    expect(r.end.type).toBe('failed')
    const { message, hint } = r.end as { message: string; hint: string }
    expect(message).toMatch(/could not be (read|opened)|could be processed/)
    expect(hint.length).toBeGreaterThan(5)
    expect(r.made).toEqual([])
  }, 60_000)
})
