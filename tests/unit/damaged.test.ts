import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import { dropDeadRuns, filesGone, GONE } from '../../src/main/binaries'
import { JobQueue, type WorkerHandle } from '../../src/main/jobs'
import { Queries } from '../../src/main/queries'
import type { FileInfo } from '../../src/shared/ipc'
import type { ToolManifest } from '../../src/shared/manifest'
import type { FromWorker } from '../../src/shared/worker-protocol'

const dir = mkdtempSync(join(tmpdir(), 'orrery damaged 港 '))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const describeFile = (path: string): Promise<FileInfo> => Promise.resolve({ path, name: 'n', ext: '', size: 1, kind: 'other', url: '' })
/** A worker that answers with `say`, or ends when it is null. "never" waits to be stopped. */
const worker = (say: FromWorker | null | 'never') => (): WorkerHandle => {
  let message: (m: FromWorker) => void = () => {}, exit: (c: number) => void = () => {}
  return { post: () => { if (say !== 'never') setTimeout(() => (say ? message(say) : exit(1)), 1) }, onMessage: (l) => { message = l }, onExit: (l) => { exit = l }, kill: () => exit(1) }
}
const failed: FromWorker = { type: 'failed', message: 'Odd', hint: 'Hm', detail: 'ENOENT yt-dlp.exe' }
const ask = (say: Parameters<typeof worker>[0], damaged: boolean) =>
  new Queries({ spawnWorker: worker(say), describe: describeFile, binDir: '', userBinDir: '', tempDir: dir, timeoutMs: 30, damaged: () => damaged }).ask('a', 'look', {}, 'k')

it('notices when the files it came with have gone', () => {
  const bin = join(dir, 'bin'), unpacked = join(dir, 'app.asar.unpacked')
  expect(filesGone(bin, unpacked)).toBe(true)
  for (const n of ['ffmpeg', 'qpdf', 'yt-dlp', 'deno', '7zip']) mkdirSync(join(bin, n), { recursive: true })
  mkdirSync(unpacked)
  expect(filesGone(bin, unpacked)).toBe(false)
  rmSync(join(bin, 'yt-dlp'), { recursive: true })
  expect(filesGone(bin, unpacked)).toBe(true)
})
it('clears the folders of dead runs only', () => {
  const root = join(dir, 'runs')
  for (const n of ['999999', String(process.pid), 'something else']) mkdirSync(join(root, n, 'job-1'), { recursive: true })
  dropDeadRuns(root)
  expect(readdirSync(root).sort()).toEqual([String(process.pid), 'something else'].sort())
  dropDeadRuns(join(dir, 'never made'))
})
it('lookups say which of the three things went wrong', async () => {
  expect(await ask('never', false)).toMatchObject({ message: 'This took too long.' })
  expect(await ask(null, false)).toMatchObject({ message: 'This stopped unexpectedly.' })
  expect(await ask(failed, false)).toMatchObject({ message: 'Odd' })
  for (const say of ['never', null, failed] as const) expect(await ask(say, true)).toMatchObject({ state: 'failed', message: GONE.message, hint: GONE.hint })
  expect(await ask({ type: 'answer', data: 5, files: [] } as FromWorker, true)).toMatchObject({ state: 'ok', data: 5 })
})
it('jobs say so too, and keep the technical detail', async () => {
  const q = new JobQueue({ tools: [{ id: 'a', name: 'A' }] as ToolManifest[], binDir: '', userBinDir: '', resumeDir: '', tempRoot: dir, outputDirFor: () => dir, describe: describeFile, spawnWorker: worker(failed), onChange: () => {}, damaged: () => true })
  q.start('a', [], {})
  await vi.waitFor(() => expect(q.list()[0]).toMatchObject({ status: 'failed', error: { ...GONE, detail: 'ENOENT yt-dlp.exe' } }))
})
