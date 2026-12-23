import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// desktop/ is a separate app with its own build and tests, so the web tools leave it alone.
export default defineConfig({
  plugins: [react()],
  server: { watch: { ignored: ['**/desktop/**'] } },
  optimizeDeps: { entries: ['index.html'] },
  test: { include: ['src/**/*.test.ts'] },
})
