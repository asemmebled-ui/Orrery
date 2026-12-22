// Opens the portable program twice, as a person might while it is hidden in the tray, and checks that the
// first copy still works. Uses its own profile. Add a link to a post on X to look that up as well.
import { chromium } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const exe = resolve(`dist/Orrery-Portable-${version}.exe`)
const link = process.argv[2]
const dir = mkdtempSync(join(tmpdir(), 'orrery-portable-'))
const profile = join(dir, 'profile')
mkdirSync(profile)
writeFileSync(join(profile, 'orrery.json'), JSON.stringify({ version: 1, settings: { hotkey: '', captureHotkey: '', closeToTray: false, homeView: 'list', outputDir: join(dir, 'out') } }))
const env = { ...process.env, ORRERY_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const PORT = 9377
const count = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length
const began = Date.now()
const say = (text) => console.log(`${((Date.now() - began) / 1000).toFixed(0)} s: ${text}`)

// Any of them may be the one that opens the window, so all can be reached the same way.
const launchers = []
const open = () => { const p = spawn(exe, [`--remote-debugging-port=${PORT}`], { env }); const done = new Promise((r) => p.once('exit', r)); launchers.push({ p, done }); return done }
const burst = Number(process.argv[3] ?? 1500)
open()
// Someone impatient double-clicks again before the first copy has finished unpacking.
const early = wait(burst).then(() => { void open() })
let browser
let where = ''
let failed = false
try {
  while (!browser && Date.now() - began < 90_000) { await wait(500); browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => undefined) }
  if (!browser) throw new Error('The first copy never opened')
  const page = browser.contexts()[0].pages()[0]
  await page.locator('.app').waitFor()
  // Where it unpacked itself, asked from Windows.
  where = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'Orrery.exe' -and $_.CommandLine -match 'renderer' -and $_.CommandLine -like '*${dir.split('\\').at(-1)}*' } | Select-Object -First 1).ExecutablePath`], { encoding: 'utf8' }).trim().replace(/\\[^\\]+$/, '')
  const before = count(where)
  say(`first copy open, ${before} files in ${where}`)
  await early
  const asked = Date.now()
  const code = await open()
  await wait(1500)
  const after = count(where)
  say(`second copy handed over in ${((Date.now() - asked - 1500) / 1000).toFixed(1)} s (code ${code}), ${after} files left`)
  if (after < before || before < 100) throw new Error(`The second copy damaged the first: ${before} files became ${after}`)

  const file = join(dir, '港 test.txt')
  writeFileSync(file, 'abc')
  // Archives need 7-Zip, one of the files that used to vanish.
  const id = await page.evaluate((p) => window.orrery.call('jobs:start', { toolId: 'archives', files: [p], options: { make: 'pack', format: 'zip', level: 'normal', name: 'test', password: '', hideNames: false } }), file)
  let job
  for (let i = 0; i < 100 && !job?.finishedAt; i++) { await wait(200); job = (await page.evaluate(() => window.orrery.call('jobs:list'))).find((x) => x.id === id) }
  say(`packed a file: ${[job.status, job.error?.message, ...job.outputs.map((o) => o.name)].filter(Boolean).join(', ')}`)
  if (job.status !== 'done') throw new Error('A job failed after the second copy closed')
  if (link) {
    await page.locator('[data-tool="x-downloader"]').first().click()
    await page.getByLabel('X link').fill(link)
    await page.locator('.download h2').first().waitFor({ timeout: 60_000 })
    const text = (await page.locator('.download').innerText()).replace(/\n+/g, ' | ')
    say(`looked up: ${text.slice(0, 160)}`)
    if (!(await page.locator('.found').count())) throw new Error('The link was not found')
  }
} catch (e) {
  failed = true
  console.error(`FAILED: ${e.message}`)
} finally {
  // Closing the last window ends the program, and the launcher then clears its own folder.
  await browser?.contexts()[0]?.pages()[0]?.evaluate(() => window.close()).catch(() => {})
  await Promise.race([Promise.all(launchers.map((l) => l.done)), wait(20_000)])
  // Only what this check started: its programs carry the name of its own folder.
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'Orrery.exe' -and $_.CommandLine -like '*${dir.split('\\').at(-1)}*' } | ForEach-Object { taskkill /pid $_.ParentProcessId /T /F }`])
  for (const { p } of launchers) if (p.exitCode === null) { failed = true; console.error('FAILED: a launcher never ended'); spawn('taskkill', ['/pid', String(p.pid), '/T', '/F']); await wait(2000) }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
if (!failed && existsSync(where)) { failed = true; console.error('FAILED: the temporary folder was left behind') }
if (!failed) say('Closed, and nothing was left behind. Passed.')
process.exit(failed ? 1 : 0)
