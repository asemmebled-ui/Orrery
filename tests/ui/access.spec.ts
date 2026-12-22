import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { THEMES } from '../../src/shared/state'
import { audit, launch, resize } from './helpers'

const TOOLS = readdirSync('src/tools').sort()

for (const theme of THEMES) {
  test(`every screen passes the accessibility checks in ${theme.name}`, async () => {
    test.setTimeout(120_000)
    const r = await launch({ homeView: 'list', theme: theme.id, reduceMotion: true }, {}, process.env['ORRERY_EXE'])
    const { page } = r
    await resize(r, 1280, 720)
    const bad: string[] = []
    const note = async (where: string): Promise<void> => { for (const f of await audit(page)) bad.push(`${where}: ${f}`) }
    const slow: string[] = []
    for (const id of TOOLS) {
      await page.getByRole('button', { name: 'Orrery, go home' }).click()
      const t = Date.now()
      await page.locator(`[data-tool="${id}"]`).first().click()
      await page.locator('.tool h1').waitFor()
      const took = Date.now() - t
      // Windows itself holds everything up while it copies the screens for the recorder.
      if (took > (id === 'screen-recorder' ? 4000 : 1500)) slow.push(`${id} ${took} ms`)
      await note(id)
    }
    await page.getByRole('button', { name: 'Orrery, go home' }).click()
    await note('list')
    await page.keyboard.press('Control+k')
    await note('palette')
    await page.keyboard.press('Escape')
    await page.keyboard.press('?')
    await note('shortcuts')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /^Jobs/ }).click()
    await note('jobs')
    await page.keyboard.press('Control+,')
    await note('settings')
    await page.getByRole('button', { name: 'Orrery, go home' }).click()
    await page.keyboard.press('l')
    await page.locator('.star').first().waitFor()
    await note('chart')
    expect(bad).toEqual([])
    expect(slow).toEqual([])
    expect(r.problems).toEqual([])
    await r.close()
  })
}
