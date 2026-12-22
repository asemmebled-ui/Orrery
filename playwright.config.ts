import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: 'tests/ui', timeout: 60_000, workers: 3, fullyParallel: true, reporter: 'list' })
