// Times from launching the packaged program to a usable home screen.
import { _electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

for (let i = 1; i <= 3; i++) {
  const profile = mkdtempSync(join(tmpdir(), 'orrery-start-'))
  const began = performance.now()
  const app = await _electron.launch({ executablePath: resolve('dist/win-unpacked/Orrery.exe'), env: { ...process.env, ORRERY_PROFILE: profile } })
  const page = await app.firstWindow()
  await page.locator('.star').first().waitFor()
  const ms = Math.round(performance.now() - began)
  const binaries = await page.evaluate(() => window.orrery.call('app:binaries'))
  console.log(`Run ${i}: ${ms} ms. Binaries: ${binaries.map((b) => `${b.name} ${b.version ?? 'MISSING'}`).join(', ')}`)
  // Closing hides to the tray by default, so quit properly.
  await app.evaluate(({ app: a }) => a.quit()).catch(() => {})
  await app.close().catch(() => {})
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
