import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Takes a folder's lock, or returns null when a living process has it. A lock left by a crash is ignored. */
export async function tryClaim(dir: string, name = 'in-use'): Promise<(() => Promise<void>) | null> {
  const lock = join(dir, name)
  await mkdir(dir, { recursive: true })
  for (;;) {
    try {
      await writeFile(lock, String(process.pid), { flag: 'wx' })
      return () => rm(lock, { force: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const owner = Number(await readFile(lock, 'utf8').catch(() => '0'))
      let alive = owner === process.pid
      try { alive ||= owner > 0 && process.kill(owner, 0) } catch { /* that process is gone */ }
      if (alive) return null
      await rm(lock, { force: true })
    }
  }
}

/** Waits for the lock instead. */
export async function claimWhenFree(dir: string, name: string, signal: AbortSignal): Promise<() => Promise<void>> {
  for (;;) {
    signal.throwIfAborted()
    const release = await tryClaim(dir, name)
    if (release) return release
    await new Promise((r) => setTimeout(r, 150))
  }
}
