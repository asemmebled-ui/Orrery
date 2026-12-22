import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { commandFor, ExplorerEntry, KEYS, openedFrom } from '../../src/main/explorer'

const EXE = "C:\\Users\\Zoë & 港\\Pro grams\\Orrery's.exe"
/** Stands in for reg.exe, so no test ever touches the registry. */
function fake(breakAt = Infinity) {
  const keys = new Map<string, Map<string, string>>([['HKCU\\Software\\Classes\\*\\shell\\Other', new Map([['', 'keep me']])]])
  const calls: string[][] = []
  const run = async (a: string[]): Promise<string> => {
    calls.push(a)
    if (calls.length === breakAt) throw new Error('Access is denied.')
    const [verb, key] = a as [string, string]
    const inside = [...keys.keys()].filter((k) => k === key || k.startsWith(`${key}\\`))
    if (verb === 'add') {
      const values = keys.get(key) ?? new Map<string, string>()
      values.set(a.includes('/v') ? a[a.indexOf('/v') + 1]! : '', a[a.indexOf('/d') + 1]!)
      keys.set(key, values)
      return ''
    }
    if (!inside.length) throw new Error('unable to find the specified registry key')
    if (verb === 'delete') { for (const k of inside) keys.delete(k); return '' }
    return [...(keys.get(key)?.values() ?? [])].join('\n')
  }
  return { keys, calls, run }
}

describe('Explorer entry', () => {
  it('adds only its own keys, and removes every trace', async () => {
    const f = fake()
    const before = JSON.stringify([...f.keys].map(([k, v]) => [k, [...v]]))
    const e = new ExplorerEntry(EXE, f.run)
    expect(await e.state()).toBe('off')
    await e.add()
    expect(await e.state()).toBe('on')
    expect([...f.keys.keys()].filter((k) => !k.endsWith('Other')).every((k) => KEYS.some((own) => k === own || k === `${own}\\command`))).toBe(true)
    expect(await new ExplorerEntry('D:\\new\\Orrery.exe', f.run).state()).toBe('other')
    await e.remove()
    expect(JSON.stringify([...f.keys].map(([k, v]) => [k, [...v]]))).toBe(before)
    await e.remove()
    expect(f.calls.every((c) => KEYS.some((own) => c[1] === own || c[1] === `${own}\\command`))).toBe(true)
  })
  it('leaves nothing behind when Windows refuses halfway', async () => {
    // Calls 1 to 4 succeed; the fifth is refused.
    const f = fake(5)
    await expect(new ExplorerEntry(EXE, f.run).add()).rejects.toThrow('denied')
    expect([...f.keys.keys()]).toEqual(['HKCU\\Software\\Classes\\*\\shell\\Other'])
  })
  it('says so when it cannot remove a key that is there', async () => {
    const f = fake()
    const e = new ExplorerEntry(EXE, f.run)
    await e.add()
    const stuck = async (a: string[]): Promise<string> => { if (a[0] === 'delete') throw new Error('Access is denied.'); return f.run(a) }
    await expect(new ExplorerEntry(EXE, stuck).remove()).rejects.toThrow('denied')
  })
  it('quotes the command so a program reads it back exactly', () => {
    // Node passes the value through the same rules reg.exe uses to read its arguments.
    const echo = (args: string[]): string[] => JSON.parse(execFileSync(process.execPath, ['-e', 'console.log(JSON.stringify(process.argv.slice(1)))', '--', ...args], { encoding: 'utf8' })) as string[]
    const value = commandFor(EXE)
    expect(echo(['/d', value])).toEqual(['/d', value])
    expect(value).toBe(`"${EXE}" --open "%1"`)
  })
  it('takes files only after the marker', () => {
    expect(openedFrom(['orrery.exe', '--open', 'C:\\a b.png', 'C:\\--hidden'])).toEqual(['C:\\a b.png', 'C:\\--hidden'])
    expect(openedFrom(['orrery.exe', '--hidden', 'C:\\a.png'])).toEqual([])
  })
})
