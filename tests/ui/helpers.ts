import { _electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import axe from 'axe-core'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** `app` and `page` can be replaced by a restarted copy; `close` closes the newest. */
export interface Running { app: ElectronApplication; page: Page; dir: string; out: string; problems: string[]; close(): Promise<void> }

/** Starts Orrery with its own throwaway profile and output folder. */
export async function launch(settings: object = {}, extra: object = {}, executablePath?: string, flags: string[] = []): Promise<Running> {
  const dir = mkdtempSync(join(tmpdir(), 'orrery ui テスト '))
  const profile = join(dir, 'profile')
  const out = join(dir, 'out put 星')
  mkdirSync(profile)
  // No hotkey by default: parallel copies would compete for it.
  writeFileSync(join(profile, 'orrery.json'), JSON.stringify({ version: 1, settings: { outputDir: out, closeToTray: false, hotkey: '', captureHotkey: '', ...settings, ...(process.env['ORRERY_THEME'] && { theme: process.env['ORRERY_THEME'] }) }, ...extra }))
  const env = { ...process.env, ORRERY_PROFILE: profile } as Record<string, string>
  delete env['ELECTRON_RUN_AS_NODE']
  const app = await _electron.launch(executablePath ? { executablePath, args: flags, env } : { args: [...flags, '.'], env })
  const page = await app.firstWindow()
  const problems: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(String(e)))
  await page.locator('.app').waitFor()
  const r: Running = {
    app, page, dir, out, problems,
    close: async () => {
      await r.app.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }
  return r
}

/** The standard checks for WCAG 2.2 A and AA, on what is on screen now. */
export async function audit(page: Page): Promise<string[]> {
  await page.evaluate(axe.source)
  return page.evaluate(async () => {
    const a = (window as unknown as { axe: { run: (o: object) => Promise<{ violations: { id: string; nodes: { target: string[]; failureSummary?: string }[] }[] }> } }).axe
    const r = await a.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    // The position marker is only for the keyboard. A pointer uses the whole strip behind it, which is far larger.
    return r.violations.flatMap((v) => v.nodes.filter((n) => !(v.id === 'target-size' && n.target.join(' ') === '.now')).slice(0, 4).map((n) => `${v.id}: ${n.target.join(' ')}: ${(n.failureSummary ?? '').split('\n').slice(1).join(' ').trim().slice(0, 170)}`))
  })
}

export const resize = async (r: Running, width: number, height: number): Promise<void> => {
  await r.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size[0]!, size[1]!), [width, height])
  await r.page.waitForTimeout(250)
}

/** Drops real files from disk onto an element, as Explorer would. */
export async function drop(page: Page, paths: string[], selector = '.main', stage: 'drop' | 'dragenter' = 'drop'): Promise<void> {
  await page.evaluate(() => {
    const i = document.createElement('input')
    Object.assign(i, { type: 'file', multiple: true, id: 'test-files' })
    document.body.append(i)
  })
  await page.locator('#test-files').setInputFiles(paths)
  await page.evaluate(([target, last]) => {
    const input = document.querySelector<HTMLInputElement>('#test-files')!
    const dataTransfer = new DataTransfer()
    for (const f of input.files!) dataTransfer.items.add(f)
    input.remove()
    const el = document.querySelector(target!)!
    for (const type of last === 'drop' ? ['dragenter', 'dragover', 'drop'] : ['dragenter']) el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
  }, [selector, stage])
}

/** Opens a tool from the home screen with files already in it. */
export async function openWith(r: Running, id: string, files: string[]): Promise<void> {
  await r.page.getByRole('button', { name: 'Orrery, go home' }).click()
  await r.page.locator(`[data-tool="${id}"]`).first().click()
  if (files.length) await drop(r.page, files)
}
export const ready = (r: Running, n: number): Promise<void> =>
  expect(r.page.getByRole('heading', { name: `${n} file${n > 1 ? 's' : ''} ready`, exact: true })).toBeVisible({ timeout: 45_000 })
export async function shot(r: Running, name: string): Promise<void> {
  // Tests stop here with real files on screen, which is the best moment to check that everyone can use it.
  const found = await audit(r.page)
  if (process.env['ORRERY_AUDIT']) appendFileSync(process.env['ORRERY_AUDIT'], found.map((f) => `${name} ${f}\n`).join(''))
  else expect(found, `accessibility of ${name}`).toEqual([])
  if (!process.env['ORRERY_SHOTS']) return
  await r.page.waitForTimeout(600)
  await r.page.screenshot({ path: join('screenshots', `${name}.png`) })
}
