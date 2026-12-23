import { defineConfig } from 'vitest/config'

// Every spec file has its own mock server and data folder, so they run side by side.
export default defineConfig({
  test: { root: import.meta.dirname, include: ['*.e2e.ts'], globalSetup: ['./build.ts'], testTimeout: 60_000, hookTimeout: 60_000, maxWorkers: 4, fileParallelism: true },
})
