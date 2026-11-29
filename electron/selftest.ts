// Headless checks for Phase 0 (`electron . --selftest`). NOTHING here prints or contacts the network:
//   - printer enumeration, winspool open/close probe (no job created)
//   - the DB copy + read, device fingerprint, license status from files
// Physical printing and the API revalidate are explicit, separate actions in the UI.
import { BrowserWindow } from 'electron'
import path from 'node:path'
import { registerSpikeHandlers } from './ipc/spike'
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
  await step('db snapshot', () => readDbSnapshot())
  await step('device fingerprint', () => getDeviceFingerprint())
  await step('license (files only)', () => buildOfflineReport())

  await step('renderer IPC round trip (built dist/index.html + preload; read-only calls only)', async () => {
    registerSpikeHandlers()
    const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false } })
    try {
      await win.loadFile(path.join(__dirname, '../dist/index.html'))
      const js = (code: string): Promise<unknown> => win.webContents.executeJavaScript(code)
      const title = await js('document.querySelector("h1")?.textContent ?? null')
      const printersRes = (await js('window.api.printers.list()')) as { ok: boolean; data?: unknown[] }
      const dbRes = (await js('window.api.db.snapshot()')) as { ok: boolean; data?: { productCount: number } }
      const fpRes = (await js('window.api.device.fingerprint()')) as { ok: boolean; data?: { deviceId: string } }
      const badArg = (await js('window.api.print.kickDrawer("")')) as { ok: boolean; error?: string }
      if (!title) throw new Error('renderer did not render the spike page')
      if (!printersRes.ok || !dbRes.ok || !fpRes.ok) throw new Error('an IPC call failed')
      if (badArg.ok) throw new Error('empty printer name was not rejected by zod')
      return { title, printers: printersRes.data?.length, products: dbRes.data?.productCount, deviceId: fpRes.data?.deviceId, emptyPrinterRejected: badArg.error }
    } finally {
      win.destroy()
    }
  })

  process.stdout.write(failures === 0 ? 'SELFTEST OK\n' : `SELFTEST FAILED (${failures})\n`)
  return failures
}
