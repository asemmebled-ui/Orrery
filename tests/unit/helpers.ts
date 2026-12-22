import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { Backend, BaseContext } from '../../src/shared/backend'
import type { FromWorker } from '../../src/shared/worker-protocol'
import { runBackend, runQuery } from '../../src/worker/run'
import { binaryPath, runBinary } from '../../src/worker/spawn'

const exec = promisify(execFile)
const binDir = resolve('resources/bin')
const place = (dir: string) => ({ binDir, userBinDir: join(dir, 'updates'), tempDir: dir })

export const hash = async (p: string): Promise<string> => createHash('sha256').update(await readFile(p)).digest('hex')

/** Runs a tool the way the app's worker does, and collects everything it reports. */
export async function runIn(dir: string, backend: Backend, files: string[], options: object, out: string, signal = new AbortController().signal, watch: (m: FromWorker) => void = () => {}) {
  const sent: FromWorker[] = []
  const outputDir = join(dir, out)
  await mkdir(join(dir, 'unfinished'), { recursive: true })
  await runBackend(backend, { type: 'run', toolId: 't', files, options: options as Record<string, unknown>, outputDir, resumeDir: join(dir, 'unfinished'), ...place(dir) }, (m) => { sent.push(m); watch(m) }, signal)
  return { sent, end: sent.at(-1)!, outputDir, made: await readdir(outputDir).catch(() => [] as string[]), outputs: sent.flatMap((m) => (m.type === 'committed' ? [m.final] : [])) }
}

export async function ask(dir: string, backend: Backend, name: string, input: unknown, signal = new AbortController().signal): Promise<{ data: never; files: string[]; end: FromWorker }> {
  let end: FromWorker | null = null
  await runQuery(backend, { type: 'query', toolId: 't', name, input, ...place(dir) }, (m) => { end = m }, signal)
  const e = end! as FromWorker
  return { end: e, data: (e.type === 'answer' ? e.data : null) as never, files: e.type === 'answer' ? e.files : [] }
}

export const tool = async (name: 'ffmpeg/ffmpeg' | 'ffmpeg/ffprobe' | 'qpdf/qpdf', args: string[]): Promise<string> =>
  (await exec(join(binDir, `${name}.exe`), args, { windowsHide: true, maxBuffer: 50_000_000 })).stdout

/** What a worker gives a tool, for calling shared pieces directly. */
export const context = (dir: string, signal = new AbortController().signal): BaseContext => {
  const p = place(dir)
  return { signal, tempDir: dir, userBinDir: p.userBinDir, binaryPath: (b) => binaryPath(p, b), spawn: (b, a, o) => runBinary(p, b, a, signal, o) }
}
