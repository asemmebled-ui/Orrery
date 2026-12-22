import { spawn as nodeSpawn, execFile } from 'node:child_process'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { UserError, type BinaryName, type SpawnOptions, type SpawnResult } from '../shared/backend'

const LOCATION: Record<BinaryName, string> = {
  ffmpeg: 'ffmpeg/ffmpeg.exe',
  ffprobe: 'ffmpeg/ffprobe.exe',
  qpdf: 'qpdf/qpdf.exe',
  'yt-dlp': 'yt-dlp/yt-dlp.exe',
  deno: 'deno/deno.exe',
  '7z': '7zip/7z.exe',
  // Fetched on first use, next to the other models.
  realesrgan: '../models/upscale/realesrgan-ncnn-vulkan.exe'
}
const KEEP = 4_000_000

export interface BinDirs { binDir: string; userBinDir: string }

/** An updated copy wins over the bundled one. */
export function binaryPath(dirs: BinDirs, name: BinaryName): string {
  const updated = join(dirs.userBinDir, LOCATION[name])
  return existsSync(updated) ? updated : join(dirs.binDir, LOCATION[name])
}

/** Runs a bundled program with an argument array. No shell is ever involved. */
export function runBinary(dirs: BinDirs, name: BinaryName, args: string[], signal: AbortSignal, { onLine, input, cwd }: SpawnOptions = {}): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const child = nodeSpawn(binaryPath(dirs, name), args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    // The program may stop reading early, which is not a failure of its own.
    child.stdin.on('error', () => {})
    child.stdin.end(input ?? '')
    const text = { out: '', err: '' }
    const partial = { out: '', err: '' }
    const take = (stream: 'out' | 'err') => (chunk: string) => {
      text[stream] = (text[stream] + chunk).slice(-KEEP)
      if (!onLine) return
      const lines = (partial[stream] + chunk).split(/\r\n|\n|\r/)
      partial[stream] = lines.pop() ?? ''
      for (const line of lines) if (line) onLine(line, stream)
    }
    child.stdout.setEncoding('utf8').on('data', take('out'))
    child.stderr.setEncoding('utf8').on('data', take('err'))
    const stop = (): void => {
      // Some of these programs start helpers, so end the whole tree.
      if (child.pid) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    }
    signal.addEventListener('abort', stop, { once: true })
    child.on('error', (e) => {
      signal.removeEventListener('abort', stop)
      const missing = (e as NodeJS.ErrnoException).code === 'ENOENT'
      reject(missing ? new UserError(`The bundled program "${name}" is missing.`, 'Reinstall Orrery. In a development copy, run "npm run setup".', String(e)) : e)
    })
    child.on('close', (code) => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) return reject(signal.reason)
      if (onLine) for (const s of ['out', 'err'] as const) if (partial[s]) onLine(partial[s], s)
      resolve({ code: code ?? -1, stdout: text.out, stderr: text.err })
    })
  })
}
