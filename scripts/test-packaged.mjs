// Runs the interface tests against the packaged program in dist/win-unpacked.
// It runs from a copy outside this project. Otherwise a package missing from the build would be
// found in the project's own node_modules, and the test would pass for the wrong reason.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const built = resolve('dist/win-unpacked')
if (!existsSync(join(built, 'Orrery.exe'))) {
  console.error('Run "npm run pack" first.')
  process.exit(1)
}
const away = mkdtempSync(join(tmpdir(), 'orrery-packaged-'))
let status
try {
  cpSync(built, away, { recursive: true })
  // Anything after "--" goes to Playwright, such as a file name.
  const r = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, ORRERY_EXE: join(away, 'Orrery.exe') } })
  status = r.status ?? 1
} finally {
  rmSync(away, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exit(status)
