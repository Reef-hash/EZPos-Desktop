// Runs vitest inside Electron-as-Node. better-sqlite3 is compiled for Electron's ABI (what ships), so
// tests that open a database cannot run under the system Node. ELECTRON_RUN_AS_NODE is inherited by
// vitest's worker processes, so every test file sees the same runtime as the real app.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const electron = require('electron')
const vitest = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs')

const r = spawnSync(electron, [vitest, ...(process.argv.slice(2).length ? process.argv.slice(2) : ['run'])], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
})
process.exit(r.status ?? 1)
