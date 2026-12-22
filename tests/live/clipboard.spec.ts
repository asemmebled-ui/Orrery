import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { rolldown } from 'rolldown'

/**
 * Tries the real reader on real Windows clipboard data, marked the way password managers mark it. Windows gives
 * each window station a clipboard of its own, so this happens in a hidden one and never touches the person's.
 */
test('the real clipboard reader leaves out what is marked private', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-clip-'))
  try {
    const entry = join(dir, 'entry.ts')
    writeFileSync(entry, `import { app } from 'electron'\nimport { writeFileSync } from 'node:fs'\nimport { readClipboard } from ${JSON.stringify(resolve('src/main/clip-reader.ts'))}\napp.disableHardwareAcceleration()\nvoid app.whenReady().then(async () => { writeFileSync(process.env['CLIP_OUT']!, JSON.stringify(await readClipboard())); app.exit() })\n`)
    const b = await rolldown({ input: entry, external: ['electron', /^node:/], platform: 'node' })
    await b.write({ file: join(dir, 'reader.cjs'), format: 'cjs' })
    const said = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolve('tests/live/tools/separate-clipboard.ps1'), '-Exe', resolve('node_modules/electron/dist/electron.exe'), '-Script', join(dir, 'reader.cjs')], { encoding: 'utf8', windowsHide: true, timeout: 100_000 })
    const got = Object.fromEntries(said.split(/\r?\n/).flatMap((l) => { const m = /^(.+?) => ran (.+)$/.exec(l.trim()); return m ? [[m[1]!, JSON.parse(m[2]!) as unknown]] : [] }))
    expect(got).toEqual({ 'plain words': { text: 'plain words' }, 'hunter2-excluded': 'private', 'hunter2-noinclude': 'private', included: { text: 'included' }, 'viewer ignore': 'private' })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
