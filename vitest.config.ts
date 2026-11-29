import { defineConfig } from 'vitest/config'

// Unit tests run in plain Node. Anything touching better-sqlite3 is built for Electron's ABI
// and is covered by scripts/test-db.mjs (run under ELECTRON_RUN_AS_NODE) instead.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
