import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { modelStates } from '../../src/main/models'
import type { ModelSpec } from '../../src/shared/models'
import { ensureModel, modelReady } from '../../src/worker/models'
import { runBinary } from '../../src/worker/spawn'
import { context } from './helpers'

const body = Buffer.from(Array.from({ length: 400_000 }, (_, i) => (i * 7919) % 251))
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')
let server: Server
let root = ''
let dir = ''
/** What the pretend GitHub does, and what it was asked. */
let mode: 'good' | 'cut' | 'noRange' | 'wrong' | 'slow' | 'gone' = 'good'
let asked: (string | undefined)[] = []
let served = body
const spec = (more: Partial<ModelSpec> = {}): ModelSpec => ({ id: 'cutout', name: 'Test model', use: '', needs: '', licence: '', url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/m`, size: served.length, sha256: sha(served), main: 'model.onnx', ...more })
const notes: number[] = []
const get = (s = spec(), signal = new AbortController().signal): Promise<string> => ensureModel(context(dir, signal), s, (share) => notes.push(share))

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'orrery models 模型 📦 '))
  server = createServer((q, r) => {
    asked.push(q.headers.range)
    if (mode === 'gone') return void r.writeHead(404).end()
    const from = mode === 'noRange' ? 0 : Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0)
    const rest = mode === 'wrong' ? Buffer.alloc(served.length) : served.subarray(from)
    r.writeHead(from ? 206 : 200, { 'content-length': rest.length })
    if (mode === 'cut') { r.write(rest.subarray(0, 150_000)); return void setTimeout(() => r.destroy(), 100) }
    if (mode === 'slow') return void r.write(rest.subarray(0, 100_000))
    r.end(rest)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
})
beforeEach(async () => { dir = await mkdtemp(join(root, 'one ')); mode = 'good'; asked = []; served = body; notes.length = 0 })
afterAll(async () => { server.closeAllConnections(); server.close(); await rm(root, { recursive: true, force: true }) })

it('fetches once, checks it, and reports real progress', async () => {
  const at = await get()
  expect((await readFile(join(at, 'model.onnx'))).equals(body)).toBe(true)
  expect(notes.every((n, i) => n >= (notes[i - 1] ?? 0)) && notes.at(-1) === 1).toBe(true)
  await get()
  expect(asked).toHaveLength(1)
  expect(await readdir(join(dir, 'models'))).toEqual(['cutout'])
  expect(modelStates(join(dir, 'models'))[0]).toMatchObject({ id: 'cutout', ready: true })
})
it('carries on after a lost connection', async () => {
  mode = 'cut'
  await expect(get()).rejects.toMatchObject({ message: 'The download stopped.' })
  const had = (await stat(join(dir, 'models', 'cutout.part'))).size
  expect(had).toBe(150_000)
  expect(modelStates(join(dir, 'models'))[0]).toEqual({ id: 'cutout', ready: false, used: had })
  mode = 'good'
  expect((await readFile(join(await get(), 'model.onnx'))).equals(body)).toBe(true)
  expect(asked).toEqual([undefined, 'bytes=150000-'])
})
it('starts again when the server cannot continue', async () => {
  await mkdir(join(dir, 'models'))
  await writeFile(join(dir, 'models', 'cutout.part'), body.subarray(0, 90_000))
  mode = 'noRange'
  expect((await readFile(join(await get(), 'model.onnx'))).equals(body)).toBe(true)
})
it('never keeps a file that fails its checksum', async () => {
  mode = 'wrong'
  await expect(get()).rejects.toMatchObject({ message: expect.stringContaining('did not match its checksum') as string })
  expect(await readdir(join(dir, 'models'))).toEqual([])
  mode = 'gone'
  await expect(get()).rejects.toMatchObject({ message: 'The model could not be downloaded.' })
})
it('keeps the finished part when stopped', async () => {
  mode = 'slow'
  const stop = new AbortController()
  setTimeout(() => stop.abort(new Error('Cancelled')), 400)
  await expect(get(spec(), stop.signal)).rejects.toThrow('Cancelled')
  expect((await stat(join(dir, 'models', 'cutout.part'))).size).toBe(100_000)
})
it('takes only the listed files out of an archive', async () => {
  await mkdir(join(dir, 'src', 'models'), { recursive: true })
  for (const f of ['run.exe', 'extra.mp4', 'models/a.bin', 'models/b.bin']) await writeFile(join(dir, 'src', f), f)
  const zip = join(dir, 'a.zip')
  await runBinary({ binDir: join(process.cwd(), 'resources/bin'), userBinDir: dir }, '7z', ['a', zip, join(dir, 'src', '*')], new AbortController().signal)
  served = await readFile(zip)
  const at = await get(spec({ main: 'run.exe', take: ['run.exe', 'models/a.bin'] }))
  expect((await readdir(at, { recursive: true })).sort()).toEqual(['models', 'models\\a.bin', 'ready.json', 'run.exe'])
  expect(existsSync(join(dir, 'models', 'cutout.part'))).toBe(false)
  expect(modelReady(context(dir), 'cutout')).toBe(false)
})
