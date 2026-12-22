import { createReadStream } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Languages, Listing } from '../../src/shared/download'
import grabber from '../../src/tools/audio-grabber/backend'
import lists, { listAddress } from '../../src/tools/playlist-downloader/backend'
import { ask, runIn, tool } from './helpers'

// A small site on this PC: a podcast feed stands in for a playlist, and one page has a poster and subtitles.
let dir = ''
let server: Server
let base = ''
const at = (n: string): string => join(dir, n)
const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.html': 'text/html; charset=utf-8', '.xml': 'application/rss+xml', '.vtt': 'text/vtt', '.jpg': 'image/jpeg' }
interface About { format: { duration: string; tags?: Record<string, string> }; streams: { codec_name: string; codec_type: string; width?: number; height?: number; tags?: Record<string, string> }[] }
const about = async (p: string): Promise<About> => JSON.parse(await tool('ffmpeg/ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', p])) as About
const episode = (n: number, file: string): string => `<item><title>Episode ${n}: 港の話</title><link>${base}/${file}</link><guid>e${n}</guid><enclosure url="${base}/${file}" type="video/mp4" length="1"/></item>`

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery lists 日本語 📻 '))
  const make = (name: string, seconds: number): Promise<string> => tool('ffmpeg/ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=15:d=${seconds}`, '-f', 'lavfi', '-i', `sine=d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-movflags', '+faststart', '-y', at(name)])
  await Promise.all([make('one.mp4', 2), make('two.mp4', 3), make('three.mp4', 4)])
  await sharp({ create: { width: 640, height: 360, channels: 3, background: '#c98a32' } }).jpeg().toFile(at('poster.jpg'))
  await writeFile(at('talk.vtt'), 'WEBVTT\n\n00:00.000 --> 00:01.000\nGood evening, harbour.\n')
  server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url!, base).pathname.slice(1))
    if (name === 'feed.xml') return void res.writeHead(200, { 'content-type': TYPES['.xml'] }).end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Harbour radio: 夕方</title><link>${base}</link><description>x</description>${episode(1, 'one.mp4')}${episode(2, 'gone.mp4')}${episode(3, 'three.mp4')}${episode(4, 'two.mp4')}</channel></rss>`)
    if (name === 'talk.html') return void res.writeHead(200, { 'content-type': TYPES['.html'] }).end(`<html><head><title>Evening talk</title></head><body><video poster="/poster.jpg" src="/two.mp4"><source src="/two.mp4" type="video/mp4"><track kind="subtitles" srclang="en" src="/talk.vtt"></video></body></html>`)
    void stat(at(name)).then(({ size }) => {
      const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
      res.writeHead(req.headers.range ? 206 : 200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': size - from, ...(req.headers.range && { 'content-range': `bytes ${from}-${size - 1}/${size}` }) })
      if (req.method === 'HEAD') return void res.end()
      createReadStream(at(name), { start: from }).pipe(res)
    }, () => res.writeHead(404).end())
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}, 60_000)
afterAll(async () => {
  server.closeAllConnections()
  server.close()
  await rm(dir, { recursive: true, force: true })
})

describe('playlists', () => {
  const o = { take: 'video', res: null, subs: null, auto: false, thumbs: false, numbered: true, list: 'Harbour radio: 夕方', browser: null }
  it('lists what is there, saves only what was picked, and names what could not be had', async () => {
    const got = (await ask(dir, lists, 'list', { url: `${base}/feed.xml`, browser: null })).data as Listing
    expect(got.title).toBe('Harbour radio: 夕方')
    expect(got.items.map((i) => [i.index, i.title])).toEqual([1, 2, 3, 4].map((n) => [n, `Episode ${n}: 港の話`]))
    const picks = got.items.filter((i) => i.index !== 1).map(({ index, id, title }) => ({ index, id, title }))
    const r = await runIn(dir, lists, [], { ...o, url: `${base}/feed.xml`, picks }, 'list')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['Harbour radio_ 夕方'])
    expect((await readdir(join(r.outputDir, r.made[0]!))).sort()).toEqual(['3 Episode 3_ 港の話.mp4', '4 Episode 4_ 港の話.mp4'])
    expect(Number((await about(r.outputs[0]!)).format.duration)).toBeCloseTo(4, 0)
    expect(Number((await about(r.outputs[1]!)).format.duration)).toBeCloseTo(3, 0)
    expect(r.sent.filter((m) => m.type === 'warning')).toMatchObject([{ file: 'Episode 2: 港の話', message: expect.stringContaining('not available') as string }])
    const seen = r.sent.flatMap((m) => (m.type === 'progress' && m.fraction !== null ? [m.fraction] : []))
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    expect(await readdir(at('unfinished'))).toEqual([])
  }, 60_000)
  it('stops midway with nothing in the output folder, then finishes when asked again', async () => {
    const picks = [1, 3, 4].map((index) => ({ index, id: `e${index}`, title: `Episode ${index}` }))
    const options = { ...o, url: `${base}/feed.xml`, picks, list: 'Again' }
    const stop = new AbortController()
    const r = await runIn(dir, lists, [], options, 'again', stop.signal, (m) => { if (m.type === 'progress' && m.fraction) stop.abort(new Error('Cancelled')) })
    expect([r.end.type, r.made]).toEqual(['cancelled', []])
    const second = await runIn(dir, lists, [], options, 'again')
    expect(second.end).toMatchObject({ type: 'done' })
    expect(second.outputs).toHaveLength(3)
  }, 60_000)
  it('takes only the subtitles and thumbnail of one video', async () => {
    const url = `${base}/talk.html`
    const list = (await ask(dir, lists, 'list', { url, browser: null })).data as Listing
    expect(list.items).toHaveLength(1)
    const langs = (await ask(dir, lists, 'languages', { url, browser: null })).data as Languages
    expect(langs).toEqual({ written: [{ code: 'en', name: 'en' }], auto: [] })
    const { index, id, title } = list.items[0]!
    const r = await runIn(dir, lists, [], { ...o, url, picks: [{ index, id, title }], take: 'none', subs: 'en', thumbs: true, list: '' }, 'extras')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made.sort()).toEqual([`${title}.en.srt`, `${title}.jpg`])
    expect(await readFile(r.outputs.find((p) => p.endsWith('.srt'))!, 'utf8')).toMatch(/00:00:00,000 --> 00:00:01,000\s+Good evening, harbour\./)
    expect(await sharp(r.outputs.find((p) => p.endsWith('.jpg'))!).metadata()).toMatchObject({ format: 'jpeg', width: 640, height: 360 })
    const none = await runIn(dir, lists, [], { ...o, url, picks: [{ index, id, title }], take: 'none', subs: 'fr' }, 'none')
    expect(none.end).toMatchObject({ type: 'failed', message: 'Subtitles in this language could not be found.' })
  }, 60_000)
  it('opens the videos of a YouTube channel, and leaves other links alone', () => {
    expect(listAddress('https://www.youtube.com/@harbour')).toBe('https://www.youtube.com/@harbour/videos')
    expect(listAddress('https://www.youtube.com/channel/UC123/')).toBe('https://www.youtube.com/channel/UC123/videos')
    expect(listAddress('https://www.youtube.com/@harbour/streams')).toBe('https://www.youtube.com/@harbour/streams')
    expect(listAddress('https://example.com/@harbour')).toBe('https://example.com/@harbour')
  })
})

describe('audio grabber', () => {
  const TITLE = '100% "夕方": a\\b & %(id)s'
  it.each([['mp3', 'mp3'], ['m4a', 'aac'], ['opus', 'opus'], ['flac', 'flac']] as const)('%s has the sound, my own tags and a square cover', async (kind, codec) => {
    const r = await runIn(dir, grabber, [], { url: `${base}/talk.html`, kind, res: null, items: null, browser: null, tags: { cover: true, title: TITLE, artist: 'Queen', album: '' } }, `tags-${kind}`)
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toHaveLength(1)
    const a = await about(r.outputs[0]!)
    const sound = a.streams.find((s) => s.codec_type === 'audio')!
    expect(sound.codec_name).toBe(codec)
    expect(Number(a.format.duration)).toBeCloseTo(3, 0)
    const tags = Object.fromEntries(Object.entries({ ...sound.tags, ...a.format.tags }).map(([k, v]) => [k.toLowerCase(), v]))
    expect([tags['title'], tags['artist']]).toEqual([TITLE, 'Queen'])
    expect(a.streams.find((s) => s.codec_type === 'video')).toMatchObject({ width: 360, height: 360 })
  }, 60_000)
})
