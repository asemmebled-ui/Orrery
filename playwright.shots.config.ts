import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: 'tests/shots', timeout: 20_000, workers: 4, fullyParallel: true, reporter: 'line' })
