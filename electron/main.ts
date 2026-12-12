// EZPos Desktop main process (Phase 0 spike).
// Creates the window and registers IPC. `--selftest` runs the non-printing checks headlessly and exits,
// so the native modules (koffi, better-sqlite3) can be proven inside the real Electron runtime.

// Polyfill __filename/__dirname BEFORE other imports — native CJS modules read them at require-time.
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
Object.defineProperty(globalThis, '__filename', { value: fileURLToPath(import.meta.url), writable: false, configurable: true })
Object.defineProperty(globalThis, '__dirname', { value: dirname(fileURLToPath(import.meta.url)), writable: false, configurable: true })

import { app, BrowserWindow, dialog } from 'electron'
import log from 'electron-log/main'
import path from 'node:path'
import { closeDb, initDatabase } from './db/connection'
import { registerAppHandlers } from './ipc/app'
import { registerProductHandlers } from './ipc/products'
import { registerSpikeHandlers } from './ipc/spike'
import { runSelfTest } from './selftest'

log.initialize({ preload: true, spyRendererConsole: true })
log.errorHandler.startCatching({ showDialog: false })
log.eventLogger.startLogging()

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 820,
    title: 'EZPos Desktop — Phase 0 spike',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  win.setMenuBarVisibility(false)

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

void app.whenReady().then(async () => {
  if (process.argv.includes('--selftest')) {
    const failures = await runSelfTest()
    app.exit(failures === 0 ? 0 : 1)
    return
  }
  try {
    // Migrates (with a pre-migration backup) before any window can touch the data.
    const init = initDatabase()
    log.info('[DB] schema v' + init.migration.toVersion + ', applied: ' + (init.migration.applied.join(', ') || 'none') + (init.migration.backupPath ? ', backup: ' + init.migration.backupPath : ''))
    registerAppHandlers(init)
    registerProductHandlers(init.db)
  } catch (err) {
    log.error('[DB] startup failed', err)
    dialog.showErrorBox('EZPos cannot start', err instanceof Error ? err.message : String(err))
    app.exit(1)
    return
  }
  registerSpikeHandlers()
  createWindow()
})

app.on('will-quit', closeDb)

// Electron quits on its own when the last window closes unless a listener exists. The self-test creates
// short-lived hidden windows, so it registers a listener that deliberately does nothing.
const isSelfTest = process.argv.includes('--selftest')
app.on('window-all-closed', () => {
  if (!isSelfTest && process.platform !== 'darwin') app.quit()
})
