// Fetches the third-party binaries Orrery bundles. Every download is pinned to a
// version and checked against its published SHA-256 before anything is unpacked.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(root, 'scripts/binaries.json'), 'utf8'))
const binDir = join(root, 'resources/bin')
const force = process.argv.includes('--force')
const stampPath = join(binDir, 'versions.json')

const readStamp = () => (existsSync(stampPath) ? JSON.parse(readFileSync(stampPath, 'utf8')) : {})
const stamp = force ? {} : readStamp()
const systemTar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')

function run(exe, args) {
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true })
  if (r.status !== 0) throw new Error(`${exe} failed: ${r.stderr || r.stdout || r.error}`)
}

async function download(name, spec, to) {
  const res = await fetch(spec.url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} from ${spec.url}`)
  const data = Buffer.from(await res.arrayBuffer())
  const actual = createHash('sha256').update(data).digest('hex')
  if (actual !== spec.sha256) throw new Error(`${name}: checksum mismatch.\n  expected ${spec.sha256}\n  got      ${actual}`)
  writeFileSync(to, data)
  console.log(`  ${name} ${spec.version}: ${(data.length / 1048576).toFixed(1)} MB, checksum OK`)
}

const wanted = Object.entries(manifest).filter(([name, s]) => !s.setupOnly && stamp[name] !== s.version)
if (!wanted.length) {
  console.log('All binaries are already in place.')
  process.exit(0)
}
if (wanted.some(([n]) => n === '7zip')) wanted.push(['7zr', manifest['7zr']])

mkdirSync(binDir, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'orrery-setup-'))
try {
  console.log(`Fetching ${wanted.map(([n]) => n).join(', ')}`)
  const fileFor = (name, spec) => join(tmp, `${name}-${spec.url.split('/').pop()}`)
  await Promise.all(wanted.map(([name, spec]) => download(name, spec, fileFor(name, spec))))

  for (const [name, spec] of wanted) {
    if (spec.setupOnly) continue
    const file = fileFor(name, spec)
    const staged = join(tmp, `staged-${name}`)
    mkdirSync(staged)
    if (spec.extract || spec.extractDir) {
      const out = join(tmp, `raw-${name}`)
      mkdirSync(out)
      run(systemTar, ['-xf', file, '-C', out])
      // Most archives wrap everything in one versioned folder; look through it.
      const entries = readdirSync(out)
      const base = entries.length === 1 && !entries[0].endsWith('.exe') ? join(out, entries[0]) : out
      if (spec.extractDir) cpSync(join(base, spec.extractDir), staged, { recursive: true })
      else for (const [target, from] of Object.entries(spec.extract)) cpSync(join(base, from), join(staged, target))
    } else if (spec.sevenZip) {
      run(fileFor('7zr', manifest['7zr']), ['x', file, `-o${staged}`, '-y', ...spec.sevenZip])
    } else {
      cpSync(file, join(staged, `${name}.exe`))
    }
    const target = join(binDir, name)
    rmSync(target, { recursive: true, force: true })
    try { renameSync(staged, target) } catch { cpSync(staged, target, { recursive: true }) }
    stamp[name] = spec.version
    writeFileSync(stampPath, JSON.stringify(stamp, null, 2))
  }
  console.log(`Installed to ${binDir}`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
