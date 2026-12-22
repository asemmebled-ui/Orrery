// Makes the portable program from dist/win-unpacked. electron-builder has its own, but there a second
// launch empties the folder that the first one is running from.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { constants, setPriority, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const app = resolve('dist/win-unpacked')
const seven = resolve('resources/bin/7zip')
const cache = join(process.env.LOCALAPPDATA, 'electron-builder/Cache')
const nsis = readdirSync(cache, { recursive: true }).filter((f) => /[\\/]Bin[\\/]makensis\.exe$/i.test(f)).map((f) => join(cache, f)).at(-1)
if (!nsis || !existsSync(join(app, 'Orrery.exe'))) throw new Error('Build the installer first: npm run dist does both.')
// What this starts takes over its priority, so the PC stays usable meanwhile.
setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
const run = (exe, args, options = {}) => {
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, ...options })
  if (r.status !== 0) throw new Error(`${exe} failed:\n${r.stdout}\n${r.stderr}`)
}
const temp = mkdtempSync(join(tmpdir(), 'orrery-make-'))
const out = resolve(`dist/Orrery-Portable-${version}.exe`)
try {
  const began = Date.now()
  // Separate blocks can be unpacked side by side.
  run(join(seven, '7z.exe'), ['a', '-t7z', '-m0=lzma2', '-mx=7', '-ms=256m', '-mmt=8', join(temp, 'app.7z'), '.'], { cwd: app })
  const root = resolve(nsis, '../..')
  run(nsis, ['-V2', `-DOUT=${out}`, `-DICON=${resolve('build/icon.ico')}`, `-DVERSION=${version}`, `-DBUILD=${version}-${Date.now().toString(36)}`, `-DSEVEN=${seven}`, `-DPACKAGE=${join(temp, 'app.7z')}`, resolve('build/portable.nsi')], { env: { ...process.env, NSISDIR: root } })
  console.log(`${out}: ${Math.round(statSync(out).size / 1e6)} MB, made in ${Math.round((Date.now() - began) / 1000)} s`)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
