import { defineConfig } from '@playwright/test'
// These use real sites, so they can fail when a site or the connection has a bad day.
export default defineConfig({ testDir: 'tests/live', timeout: 120_000, workers: 3, fullyParallel: true, reporter: 'list', retries: 1 })
