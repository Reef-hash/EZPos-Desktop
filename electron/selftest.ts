// Headless checks for Phase 0 (`electron . --selftest`). NOTHING here prints or contacts the network:
//   - printer enumeration, winspool open/close probe (no job created)
//   - the DB copy + read, device fingerprint, license status from files
// Physical printing and the API revalidate are explicit, separate actions in the UI.
import { BrowserWindow } from 'electron'
import path from 'node:path'
import { closeDb, initDatabase } from './db/connection'
import { registerAppHandlers } from './ipc/app'
import { registerSpikeHandlers } from './ipc/spike'
import fs from 'node:fs'
import os from 'node:os'
import Database from 'better-sqlite3'
import { MIGRATIONS } from './db/migrations'
import { runMigrations } from './db/migrate'
import { dataDir } from './licensing/files'
import { readDbSnapshot } from './db/spikeDb'
import { listPrinters } from './hardware/printers'
import { probePrinter } from './hardware/winspool'
import { renderLabelPreview } from './hardware/printers'
import { getDeviceFingerprint } from './licensing/fingerprint'
import { buildOfflineReport } from './licensing/report'

export async function runSelfTest(): Promise<number> {
  let failures = 0
  const step = async (name: string, fn: () => unknown | Promise<unknown>): Promise<void> => {
    try {
      const out = await fn()
      process.stdout.write(`PASS ${name}\n${JSON.stringify(out, null, 2)}\n\n`)
    } catch (err) {
      failures++
      process.stdout.write(`FAIL ${name}: ${err instanceof Error ? err.stack : String(err)}\n\n`)
    }
  }

  const printers = await listPrinters().catch(() => [])
  await step('printers', () => printers.map((p) => `${p.name}${p.isDefault ? ' (default)' : ''}`))
  await step('winspool probe (open/close, no job)', () => {
    if (printers.length === 0) throw new Error('no printers installed')
    const results = printers.map((p) => ({ printer: p.name, ...probePrinter(p.name) }))
    const bad = probePrinter('__no_such_printer__')
    if (bad.ok) throw new Error('probe of a nonexistent printer unexpectedly succeeded')
    return { results, expectedFailureForMissingPrinter: bad }
  })
  await step('label html preview (pdf pages + media box, png; no printing)', () => renderLabelPreview())
  await step('migrate a COPY of the live DB (original untouched)', () => {
    const src = path.join(dataDir(), 'EZPos.db')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-migcopy-'))
    const copy = path.join(dir, 'EZPos.db')
    fs.copyFileSync(src, copy)
    const before = fs.statSync(src).mtimeMs
    const db = new Database(copy)
    try {
      const r = runMigrations(db, MIGRATIONS, copy)
      const again = runMigrations(db, MIGRATIONS, copy)
      if (fs.statSync(src).mtimeMs !== before) throw new Error('original DB was modified')
      return { ...r, backupExists: r.backupPath ? fs.existsSync(r.backupPath) : false, secondRunApplied: again.applied.length }
    } finally {
      db.close()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
  await step('db snapshot', () => readDbSnapshot())
  await step('device fingerprint', () => getDeviceFingerprint())
  await step('license (files only)', () => buildOfflineReport())

  await step('renderer IPC round trip (built dist/index.html + preload; read-only calls only)', async () => {
    registerSpikeHandlers()
    // Fresh temp DB: the self-test must never migrate the live database.
    const tmpDb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-selftest-')), 'EZPos.db')
    registerAppHandlers(initDatabase(tmpDb))
    const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false } })
    try {
      await win.loadFile(path.join(__dirname, '../dist/index.html'))
      const js = (code: string): Promise<unknown> => win.webContents.executeJavaScript(code)
      await new Promise((r) => setTimeout(r, 500))
      fs.writeFileSync(path.join(os.tmpdir(), 'ezpos-shell.png'), (await win.webContents.capturePage()).toPNG())
      const title = await js('document.querySelector("h1")?.textContent ?? null')
      const footer = await js('document.querySelector("aside")?.textContent ?? null')
      const printersRes = (await js('window.api.printers.list()')) as { ok: boolean; data?: unknown[] }
      const dbRes = (await js('window.api.db.snapshot()')) as { ok: boolean; data?: { productCount: number } }
      const fpRes = (await js('window.api.device.fingerprint()')) as { ok: boolean; data?: { deviceId: string } }
      const badArg = (await js('window.api.print.kickDrawer("")')) as { ok: boolean; error?: string }
      if (!title) throw new Error('renderer did not render the spike page')
      if (!printersRes.ok || !dbRes.ok || !fpRes.ok) throw new Error('an IPC call failed')
      if (badArg.ok) throw new Error('empty printer name was not rejected by zod')
      return { title, sidebar: footer, printers: printersRes.data?.length, products: dbRes.data?.productCount, deviceId: fpRes.data?.deviceId, emptyPrinterRejected: badArg.error }
    } finally {
      win.destroy()
      closeDb()
    }
  })

  process.stdout.write(failures === 0 ? 'SELFTEST OK\n' : `SELFTEST FAILED (${failures})\n`)
  return failures
}
