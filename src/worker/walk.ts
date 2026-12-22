import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export interface Found { path: string; size: number; at: number; ino: bigint; dev: bigint; links: number; /** Kept in the cloud only. Reading it would download it. */ away: boolean }
const LANES = 48

/** Visits every file below some folders. Links are never followed, so nothing is counted twice and no loop can form. */
export async function walk(roots: string[], signal: AbortSignal, onFile: (f: Found) => void, onDir: (path: string, ok: boolean) => void = () => {}): Promise<void> {
  const waiting = [...roots]
  let busy = 0
  let wake: (() => void)[] = []
  const lane = async (): Promise<void> => {
    for (;;) {
      signal.throwIfAborted()
      const dir = waiting.pop()
      if (dir === undefined) {
        if (!busy) { for (const w of wake) w(); wake = []; return }
        await new Promise<void>((r) => wake.push(r))
        continue
      }
      busy++
      try {
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => null)
        onDir(dir, entries !== null)
        const files: string[] = []
        for (const e of entries ?? []) {
          if (e.isSymbolicLink()) continue
          if (e.isDirectory()) waiting.push(join(dir, e.name))
          else if (e.isFile()) files.push(join(dir, e.name))
        }
        await Promise.all(files.map(async (path) => {
          const s = await lstat(path, { bigint: true }).catch(() => null)
          if (s?.isFile()) onFile({ path, size: Number(s.size), at: Number(s.mtimeMs), ino: s.ino, dev: s.dev, links: Number(s.nlink), away: s.size > 4096n && s.blocks === 0n })
        }))
      } finally {
        busy--
        for (const w of wake) w()
        wake = []
      }
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))
}
