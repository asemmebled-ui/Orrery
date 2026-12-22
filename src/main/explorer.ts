import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'

/** Both live under the signed-in person only. Nothing here needs, or asks for, administrator rights. */
export const KEYS = ['HKCU\\Software\\Classes\\*\\shell\\Orrery', 'HKCU\\Software\\Classes\\Directory\\shell\\Orrery'] as const
export const LABEL = 'Open in Orrery'
/** Everything after this word on the command line is a file to open. */
export const OPEN = '--open'

export const openedFrom = (argv: readonly string[]): string[] => (argv.includes(OPEN) ? argv.slice(argv.indexOf(OPEN) + 1).filter(Boolean).slice(0, 500) : [])
export const commandFor = (exe: string): string => `"${exe}" ${OPEN} "%1"`

type Run = (args: string[]) => Promise<string>
const reg: Run = async (args) => (await promisify(execFile)(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'reg.exe'), args, { windowsHide: true })).stdout

/** The optional entry in Explorer's right-click menu. Asking first is the caller's job. */
export class ExplorerEntry {
  constructor(private readonly exe: string, private readonly run: Run = reg) {}

  /** `other` means the entry is there but starts a copy of Orrery somewhere else. */
  async state(): Promise<'on' | 'off' | 'other'> {
    const found = await Promise.all(KEYS.map((k) => this.run(['query', `${k}\\command`, '/ve']).catch(() => '')))
    if (found.every((f) => f.toLowerCase().includes(commandFor(this.exe).toLowerCase()))) return 'on'
    return found.some((f) => f.includes(OPEN)) ? 'other' : 'off'
  }
  async add(): Promise<void> {
    try {
      for (const k of KEYS) {
        await this.run(['add', k, '/ve', '/t', 'REG_SZ', '/d', LABEL, '/f'])
        await this.run(['add', k, '/v', 'Icon', '/t', 'REG_SZ', '/d', `"${this.exe}"`, '/f'])
        await this.run(['add', `${k}\\command`, '/ve', '/t', 'REG_SZ', '/d', commandFor(this.exe), '/f'])
      }
    } catch (e) {
      // Half an entry is worse than none.
      await this.remove().catch(() => {})
      throw e
    }
  }
  async remove(): Promise<void> {
    for (const k of KEYS) {
      // Only a key that is there is deleted, so a real refusal is never mistaken for "already gone".
      const there = await this.run(['query', k]).then(() => true, () => false)
      if (there) await this.run(['delete', k, '/f'])
    }
  }
}
