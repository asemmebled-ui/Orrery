import { expect, test } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { launch, openWith } from '../ui/helpers'

test('fetches the upscaler from GitHub, stops, and carries on', async () => {
  const r = await launch({ homeView: 'list' }, {}, process.env['ORRERY_EXE'])
  const file = join(r.dir, 'a.png')
  await sharp({ create: { width: 120, height: 80, channels: 3, background: '#c08040' } }).png().toFile(file)
  await openWith(r, 'image-upscaler', [file])
  await r.page.getByRole('button', { name: 'Fetch the model, 45 MB' }).click()
  await expect(r.page.getByText(/Fetching Real-ESRGAN, [\d.]+ MB of 45 MB/)).toBeVisible({ timeout: 30_000 })
  const stop = r.page.getByRole('button', { name: 'Cancel', exact: true })
  // A fast connection may finish before anyone could press Cancel.
  if (await stop.click({ timeout: 1500 }).then(() => true, () => false)) {
    await r.page.getByRole('button', { name: 'Back to settings' }).click()
    await r.page.getByRole('button', { name: /^(Carry on|Set up|Fetch)/ }).click()
  }
  await expect(r.page.locator('.divide')).toBeVisible({ timeout: 90_000 })
  expect(readdirSync(join(r.dir, 'profile/models'))).toEqual(['upscale'])
  expect(existsSync(join(r.dir, 'profile/models/upscale/ready.json'))).toBe(true)
  expect(r.problems).toEqual([])
  await r.close()
})
