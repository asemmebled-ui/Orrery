import { createReadStream } from 'node:fs'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { defineManifest } from '../../src/shared/manifest'
import youtube from '../../src/tools/youtube-downloader/backend'
import { explainDownload, heightsOf, makeDownloader } from '../../src/worker/ytdlp'
import { hash, runIn, tool } from './helpers'

// A tiny website on this PC stands in for a video site, so these tests need no internet.
const local = makeDownloader(defineManifest({ id: 'local', number: 1, name: 'Local', category: 'downloads', description: '', keywords: [], accepts: { extensions: [], urls: ['127.0.0.1'] }, icon: '' }))
let dir = ''
let video = ''
let server: Server
let base = ''
let slow = false
let sent = 0
let ranges: string[] = []
const O = { kind: 'video', res: null, items: null, browser: null }

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'orrery dl 日本語 📼 '))
  video = join(dir, 'source.mp4')
  await tool('ffmpeg/ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8', '-f', 'lavfi', '-i', 'sine=d=8', '-c:v', 'libx264', '-b:v', '4M', '-minrate', '4M', '-maxrate', '4M', '-bufsize', '4M', '-c:a', 'aac', '-movflags', '+faststart', '-y', video])
  const { size } = await stat(video)
  server = createServer((req, res) => {
    if (!req.url?.includes('.mp4')) return void res.writeHead(404).end()
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0)
    if (req.method === 'GET') ranges.push(req.headers.range ?? '')
    res.writeHead(req.headers.range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': size - from, ...(req.headers.range && { 'content-range': `bytes ${from}-${size - 1}/${size}` }) })
    if (req.method === 'HEAD') return void res.end()
    const body = createReadStream(video, { start: from, highWaterMark: 32_768 })
    if (!slow) return void body.pipe(res)
    body.on('data', (chunk) => { body.pause(); res.write(chunk); sent += chunk.length; setTimeout(() => body.resume(), 45) }).on('end', () => res.end())
    res.on('close', () => body.destroy())
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  server.closeAllConnections()
  server.close()
  await rm(dir, { recursive: true, force: true })
})

describe('downloads', () => {
  it('saves the whole video, with real progress and nothing left over', async () => {
    const r = await runIn(dir, local, [], { ...O, url: `${base}/港の夕方.mp4` }, 'dl')
    expect(r.end).toMatchObject({ type: 'done' })
    expect(r.made).toEqual(['港の夕方.mp4'])
    expect(await hash(r.outputs[0]!)).toBe(await hash(video))
    expect(r.sent.find((m) => m.type === 'title')).toMatchObject({ text: '港の夕方' })
    const seen = r.sent.flatMap((m) => (m.type === 'progress' && m.fraction !== null ? [m.fraction] : []))
    expect(seen.length).toBeGreaterThan(1)
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    expect(await readdir(join(dir, 'unfinished'))).toEqual([])
  })
  it('stops midway, then carries on from the same place', async () => {
    slow = true
    sent = 0
    ranges = []
    const stop = new AbortController()
    const url = `${base}/long.mp4`
    const running = runIn(dir, local, [], { ...O, url }, 'resume', stop.signal)
    // Goes by what has really arrived, since a fixed time means little on a busy PC.
    await expect.poll(() => sent, { timeout: 20_000, interval: 50 }).toBeGreaterThan(65_536)
    const twin = runIn(dir, local, [], { ...O, url }, 'twin')
    await expect.poll(() => sent, { timeout: 20_000, interval: 50 }).toBeGreaterThan(1_000_000)
    stop.abort(new Error('Cancelled'))
    const first = await running
    expect(first.end.type).toBe('cancelled')
    expect(first.made).toEqual([])
    expect((await twin).end).toMatchObject({ type: 'failed', message: 'This is already being downloaded.' })
    slow = false
    ranges = []
    const second = await runIn(dir, local, [], { ...O, url }, 'resume')
    expect(second.end.type).toBe('done')
    expect(ranges.some((x) => Number(/bytes=(\d+)/.exec(x)?.[1]) > 30_000)).toBe(true)
    expect(await hash(second.outputs[0]!)).toBe(await hash(video))
  }, 40_000)
  it('makes an MP3 that lasts as long as the video', async () => {
    const r = await runIn(dir, local, [], { ...O, kind: 'mp3', url: `${base}/song.mp4` }, 'mp3')
    expect(r.made).toEqual(['song.mp3'])
    const about = JSON.parse(await tool('ffmpeg/ffprobe', ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', r.outputs[0]!])) as { format: { duration: string }; streams: { codec_name: string }[] }
    expect(about.streams[0]!.codec_name).toBe('mp3')
    expect(Number(about.format.duration)).toBeCloseTo(8, 0)
  })
  it('refuses links for other sites, and anything that is not a link', async () => {
    for (const url of ['https://example.com/watch?v=1', 'https://youtube.com.evil.example/x']) {
      expect((await runIn(dir, youtube, [], { ...O, url }, 'no')).end, url).toMatchObject({ type: 'failed', message: 'This is not a link YouTube downloader can use.' })
    }
    for (const url of ['--exec calc.exe', 'file:///C:/Windows/win.ini', 'javascript:alert(1)']) expect((await runIn(dir, youtube, [], { ...O, url }, 'no')).end.type, url).toBe('failed')
    const missing = await runIn(dir, local, [], { ...O, url: `${base}/nothing` }, 'no')
    expect(missing.end).toMatchObject({ type: 'failed', message: 'This video is not available.' })
  })
})

it('explains real yt-dlp errors in plain words', () => {
  const cases: [string, string][] = [
    ['ERROR: [youtube] yZIXLfi8CZQ: Private video. If the owner of this video has granted you access, please sign in. Use --cookies-from-browser', 'This video is private.'],
    ['ERROR: [youtube] aaaaaaaaaaa: This video is unavailable', 'This video is not available.'],
    ['ERROR: [youtube] 6kLq3WMV1nU: Sign in to confirm your age. This video may be inappropriate for some users.', 'This video has an age limit, so the site wants a sign-in.'],
    ['ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies-from-browser', 'The site thinks this request came from a robot.'],
    ['ERROR: [twitter] 20: No video could be found in this tweet', 'There is no video in this post.'],
    ['ERROR: [youtube] jfKfPfyJRdk: This live stream recording is not available.', 'This live stream has ended, and no recording was kept.'],
    ['ERROR: [twitter] 1: NSFW tweet requires authentication. Use --cookies', 'This post needs a sign-in.'],
    ["ERROR: [youtube] x: Unable to download API page: <urllib3.HTTPSConnection>: Failed to resolve 'www.youtube.com' ([Errno 11001] getaddrinfo failed)", 'The site could not be reached.'],
    ['ERROR: Could not copy Chrome cookie database. See https://github.com/yt-dlp', 'The sign-in could not be read from that browser.'],
    ['ERROR: [youtube] x: Something new broke', 'The download did not work.']
  ]
  for (const [raw, message] of cases) expect(explainDownload(`WARNING: x\n${raw}\n`).message, raw).toBe(message)
})

it('lists resolutions once each, for tall videos too', () => {
  expect(heightsOf([
    { height: 1920, width: 1080, vcodec: 'vp9', acodec: 'none', filesize: 50 }, { height: 1920, width: 1080, vcodec: 'avc1.64', acodec: 'none', filesize: 80 }, { height: 640, width: 360, filesize_approx: 9 },
    { vcodec: 'none', acodec: 'mp4a', ext: 'm4a', filesize: 5 }, { height: 90, width: 160, vcodec: 'none', acodec: 'none', ext: 'mhtml' }
  ])).toEqual([{ res: 1080, size: 85 }, { res: 360, size: 9 }])
})
