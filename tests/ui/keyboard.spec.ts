import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, resize } from './helpers'

const TOOLS = readdirSync('src/tools').sort()
interface Stop { name: string; seen: boolean; ring: boolean; id: number }
const HALVES = [TOOLS.slice(0, 32), TOOLS.slice(32)]

for (const [n, tools] of HALVES.entries()) {
  test(`every control in every tool can be reached with Tab, part ${n + 1}`, async () => {
    test.setTimeout(120_000)
    const r = await launch({ homeView: 'list', reduceMotion: true }, {}, process.env['ORRERY_EXE'])
    const { page } = r
    await resize(r, 1280, 720)
    const bad: string[] = []
    for (const id of [...tools, ...(n ? ['settings'] : [])]) {
      if (id === 'settings') await page.keyboard.press('Control+,')
      else {
        await page.getByRole('button', { name: 'Orrery, go home' }).click()
        await page.locator(`[data-tool="${id}"]`).first().click()
        await page.locator('.tool h1').waitFor()
      }
      await page.waitForTimeout(120)
      // What Tab should be able to reach: one stop for each group of radio buttons.
      const wanted = await page.evaluate(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        const groups = new Set<string>()
        let i = 0
        for (const e of document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex], summary, audio[controls], video[controls]')) {
          if (e.tabIndex < 0 || e.matches(':disabled') || !e.checkVisibility({ visibilityProperty: true }) || e.closest('[inert]')) continue
          if (e instanceof HTMLInputElement && e.type === 'radio') { if (groups.has(e.name)) continue; groups.add(e.name) }
          i++
        }
        return i
      })
      const stops: Stop[] = []
      for (let i = 0; i < wanted + 12; i++) {
        await page.keyboard.press('Tab')
        const stop = await page.evaluate(() => {
          const e = document.activeElement as (HTMLElement & { stop?: number }) | null
          if (!e || e === document.body) return null
          const w = window as unknown as { stops?: number }
          e.stop ??= w.stops = (w.stops ?? 0) + 1
          const drawn = (x: Element, pseudo?: string): boolean => { const s = getComputedStyle(x, pseudo); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 }
          const b = (e.closest('label') ?? e).getBoundingClientRect()
          return {
            id: e.stop, name: `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}"`,
            seen: b.width > 0 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight,
            ring: drawn(e) || drawn(e, '::after') || (e.closest('label') !== null && drawn(e.closest('label')!)) || (e.parentElement !== null && drawn(e.parentElement)) || e.matches('.crop, .orrery .hub, .star')
          }
        })
        if (!stop || stops.some((s) => s.id === stop.id)) break
        stops.push(stop)
      }
      for (const s of stops) { if (!s.seen) bad.push(`${id}: ${s.name} is off the screen`); if (!s.ring) bad.push(`${id}: ${s.name} shows no focus`) }
      if (stops.length < wanted) bad.push(`${id}: Tab reached ${stops.length} of ${wanted}, last ${stops.at(-1)?.name}`)
    }
    expect(bad).toEqual([])
    expect(r.problems).toEqual([])
    await r.close()
  })
}

test('a whole job without the mouse', async () => {
  const r = await launch({}, {}, process.env['ORRERY_EXE'])
  const { page } = r
  const src = join(r.dir, '港 no mouse.png')
  await sharp({ create: { width: 900, height: 600, channels: 3, background: '#c98a3c' } }).png().toFile(src)
  await r.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [p] })) as never }, src)
  const until = async (name: string | RegExp): Promise<void> => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab')
      const now = await page.evaluate(() => { const e = document.activeElement; return (e?.getAttribute('aria-label') ?? e?.textContent ?? '').trim() })
      if (typeof name === 'string' ? now === name : name.test(now)) return
    }
    throw new Error(`Tab never reached ${name}`)
  }
  await page.keyboard.press('Control+k')
  await page.keyboard.type('resize')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Resizer', level: 1 })).toBeVisible()
  await until('Choose files')
  await page.keyboard.press('Enter')
  await expect(page.locator('.ruler.x')).toHaveText('900 px')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('heading', { name: '1 file ready' })).toBeVisible()
  await until('Send to…')
  await page.keyboard.press('Enter')
  await until('Checksums')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Checksums', level: 1 })).toBeVisible()
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.stage')).toContainText(/[0-9a-f]{64}/)
  expect(readdirSync(r.out)).toHaveLength(1)
  expect(r.problems).toEqual([])
  await r.close()
})
