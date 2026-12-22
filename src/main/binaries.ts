import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { BinaryInfo } from '../shared/ipc'

const NOTES: [key: string, name: string, note: string][] = [
  ['ffmpeg', 'ffmpeg', 'Video and audio'],
  ['qpdf', 'qpdf', 'PDF passwords and structure'],
  ['yt-dlp', 'yt-dlp', 'Downloads'],
  ['deno', 'Deno', 'Runs the scripts YouTube needs'],
  ['7zip', '7-Zip', 'Archives']
]

/** What the setup script installed. A null version means the program is missing. */
export function binaryInfo(binDir: string, userBinDir: string): BinaryInfo[] {
  const versions = { ...readVersions(binDir), ...readVersions(userBinDir) }
  return NOTES.map(([key, name, note]) => ({ name, note, version: existsSync(join(binDir, key)) ? (versions[key] ?? null) : null }))
}

/** Whether files Orrery came with have gone while it was running, for example cleared out of a temporary folder. */
export const filesGone = (binDir: string, unpacked: string): boolean => !existsSync(unpacked) || NOTES.some(([key]) => !existsSync(join(binDir, key)))
export const GONE = { message: 'Some of Orrery’s own files have disappeared.', hint: 'Nothing is wrong with your file or link. Right-click the Orrery icon near the clock, choose Quit, then open Orrery again. If this comes back, install it again.' }

function readVersions(dir: string): Record<string, string> {
  try {
    return JSON.parse(readFileSync(join(dir, 'versions.json'), 'utf8')) as Record<string, string>
  } catch {
    return {} // Missing programs are reported by the caller.
  }
}

/** After Orrery itself is updated, the bundled yt-dlp can be newer than the copy the person downloaded earlier. */
export function dropOlderCopy(binDir: string, userBinDir: string): void {
  const mine = readVersions(userBinDir)['yt-dlp']
  const bundled = readVersions(binDir)['yt-dlp']
  // Versions are dates, such as 2026.12.12, so text order is date order.
  if (mine && bundled && mine <= bundled) rmSync(userBinDir, { recursive: true, force: true })
}

/** Clears the temporary folders of runs that ended without tidying up. Each is named after its process. */
export function dropDeadRuns(root: string, alive: (pid: number) => boolean = running): void {
  if (!existsSync(root)) return
  for (const name of readdirSync(root)) if (/^\d+$/.test(name) && !alive(Number(name))) try { rmSync(join(root, name), { recursive: true, force: true }) } catch { /* Still in use. Next time, then. */ }
}
function running(pid: number): boolean {
  // Signal 0 only asks. "Not allowed" still means it is there.
  try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' }
}

/** Removes unfinished downloads nobody came back to. */
export function dropStale(dir: string, days: number): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    try {
      if (Date.now() - statSync(path).mtimeMs > days * 86_400_000) rmSync(path, { recursive: true, force: true })
    } catch { /* in use, so not stale */ }
  }
}
