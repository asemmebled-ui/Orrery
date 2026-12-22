import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { FileRegistry, parseRange } from '../../src/main/files'
import { JobQueue, type WorkerHandle } from '../../src/main/jobs'
import { Store } from '../../src/main/store'
import { requests, type FileInfo, type JobView } from '../../src/shared/ipc'
import type { ToolManifest } from '../../src/shared/manifest'
import type { FromWorker, RunMessage, ToWorker } from '../../src/shared/worker-protocol'

const dir = mkdtempSync(join(tmpdir(), 'orrery-main-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

class FakeWorker implements WorkerHandle {
  sent: ToWorker[] = []
  killed = false
  private message: (m: FromWorker) => void = () => {}
  private exit: (c: number) => void = () => {}
  post = (m: ToWorker): void => void this.sent.push(m)
  onMessage = (l: (m: FromWorker) => void): void => { this.message = l }
  onExit = (l: (c: number) => void): void => { this.exit = l }
  kill = (): void => { this.killed = true; this.exit(1) }
  say = (m: FromWorker): void => this.message(m)
  die = (): void => this.exit(9)
}

function queue() {
  const workers: FakeWorker[] = []
  let latest: JobView[] = []
  const q = new JobQueue({
    tools: [{ id: 'a', name: 'A' }] as ToolManifest[], binDir: '', userBinDir: '', resumeDir: '', tempRoot: dir, graceMs: 40, outputDirFor: () => dir,
    describe: (path) => Promise.resolve({ path, name: 'n', ext: '', size: 1, kind: 'other', url: '' } satisfies FileInfo),
    spawnWorker: () => { const w = new FakeWorker(); workers.push(w); return w },
    onChange: (jobs) => { latest = jobs }
  })
  const status = (id: string): string | undefined => q.list().find((j) => j.id === id)?.status
  return { q, workers, status, jobs: () => latest }
}

describe('job queue', () => {
  it('hands the worker everything it needs to run', async () => {
    const { q, workers } = queue()
    q.start('a', ['C:\\x.png'], { size: 1 })
    await vi.waitFor(() => expect(workers[0]?.sent).toHaveLength(1))
    expect(workers[0]!.sent[0]).toMatchObject({ type: 'run', toolId: 'a', files: ['C:\\x.png'], options: { size: 1 }, outputDir: dir } satisfies Partial<RunMessage>)
  })
  it('runs two at a time, reports progress, then starts the next on a reused worker', async () => {
    const { q, workers, status, jobs } = queue()
    const ids = [1, 2, 3].map(() => q.start('a', [], {}))
    await vi.waitFor(() => expect(workers).toHaveLength(2))
    expect(ids.map(status)).toEqual(['running', 'running', 'queued'])
    workers[0]!.say({ type: 'progress', fraction: 0.4, note: 'Half' })
    await vi.waitFor(() => expect(jobs().some((j) => j.progress === 0.4 && j.note === 'Half')).toBe(true))
    workers[0]!.say({ type: 'done', data: 7 })
    await vi.waitFor(() => expect(status(ids[2]!)).toBe('running'))
    expect(q.list().filter((j) => j.status === 'done')).toMatchObject([{ data: 7, progress: 1 }])
    await new Promise((r) => setTimeout(r, 30))
    expect(workers).toHaveLength(2)
  })
  it('survives a worker crash, removes the partial file, and keeps working', async () => {
    const { q, workers, status } = queue()
    const id = q.start('a', [], {})
    await vi.waitFor(() => expect(workers[0]?.sent).toHaveLength(1))
    const [temp, final, precious] = ['t.part', 'claimed.txt', 'has content.txt'].map((n) => join(dir, n)) as [string, string, string]
    writeFileSync(temp, 'partial')
    writeFileSync(final, '')
    writeFileSync(precious, 'keep me')
    workers[0]!.say({ type: 'reserved', temp, final })
    workers[0]!.say({ type: 'reserved', temp: join(dir, 'none'), final: precious })
    workers[0]!.die()
    await vi.waitFor(() => expect(status(id)).toBe('failed'))
    expect([temp, final, precious].map(existsSync)).toEqual([false, false, true])
    const next = q.retry(id)
    await vi.waitFor(() => expect(workers).toHaveLength(2))
    expect(status(next)).toBe('running')
  })
  it('cancels politely, then by force', async () => {
    const { q, workers, status } = queue()
    const [a, b] = [q.start('a', [], {}), q.start('a', [], {})]
    await vi.waitFor(() => expect(workers.filter((w) => w.sent.length)).toHaveLength(2))
    q.cancel(a)
    q.cancel(b)
    workers.find((w) => w.sent.some((m) => m.type === 'cancel'))!.say({ type: 'cancelled' })
    await vi.waitFor(() => expect([status(a), status(b)]).toEqual(['cancelled', 'cancelled']))
    expect(workers.filter((w) => w.killed)).toHaveLength(1)
  })
  it('cancels a waiting job without starting it', async () => {
    const { q, workers, status } = queue()
    const ids = [1, 2, 3].map(() => q.start('a', [], {}))
    q.cancel(ids[2]!)
    await vi.waitFor(() => expect(status(ids[2]!)).toBe('cancelled'))
    expect(workers.length).toBeLessThanOrEqual(2)
  })
})

describe('store', () => {
  it('saves, reloads and sets a damaged file aside', () => {
    const file = join(dir, 'store', 'orrery.json')
    const s = new Store(file)
    s.patchSettings({ theme: 'atlas' })
    s.touch('checksum')
    s.toggleFavourite('checksum')
    s.savePreset('checksum', 'Mine', { a: 1 })
    s.savePreset('checksum', 'Mine', { a: 2 })
    const again = new Store(file).get()
    expect(again.settings.theme).toBe('atlas')
    expect(again.usage['checksum']?.count).toBe(1)
    expect(again.presets['checksum']).toMatchObject([{ name: 'Mine', options: { a: 2 } }])
    expect(() => s.import('{"settings":{"theme":"nope"}}')).toThrow()
    expect(new Store(file).get().settings.theme).toBe('atlas')
    writeFileSync(file, '{broken')
    const fresh = new Store(file)
    expect(fresh.get().settings.theme).toBe('observatory')
    expect(readFileSync(fresh.recoveredFrom!, 'utf8')).toBe('{broken')
    expect(readdirSync(join(dir, 'store')).some((f) => f.endsWith('.tmp'))).toBe(false)
  })
})

describe('boundaries', () => {
  it('serve only registered files, with byte ranges', async () => {
    const p = join(dir, 'clip.mp4')
    writeFileSync(p, '0123456789')
    const reg = new FileRegistry()
    const token = new URL((await reg.describe(p)).url).pathname.split('/').pop()!
    const part = await reg.serve(token, new Request('http://x', { headers: { range: 'bytes=2-4' } }))
    expect([part.status, await part.text(), part.headers.get('content-range')]).toEqual([206, '234', 'bytes 2-4/10'])
    expect((await reg.serve('guess', new Request('http://x'))).status).toBe(404)
    expect(await reg.describe(dir)).toMatchObject({ kind: 'folder', url: '' })
    expect(parseRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 })
    expect(parseRange('bytes=20-', 10)).toBe('invalid')
  })
  it('refuse malformed requests from the interface', () => {
    const bad: [keyof typeof requests, unknown][] = [
      ['settings:patch', { theme: 'x' }], ['settings:patch', { unknown: 1 }], ['settings:patch', { outputDir: 'relative\\path' }],
      ['usage:touch', '../../etc'], ['jobs:start', { toolId: 'a', files: ['x.png'], options: {} }], ['files:open', 'https://evil.example']
    ]
    for (const [channel, input] of bad) expect(requests[channel].safeParse(input).success, `${channel} ${JSON.stringify(input)}`).toBe(false)
    const patch = requests['settings:patch'].parse({ theme: 'atlas' })
    expect(patch).toEqual({ theme: 'atlas' })
  })
})
