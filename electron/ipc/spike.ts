// IPC handlers for the Phase 0 spike. Thin on purpose: validate input -> call a service -> wrap in Result.
import { ipcMain } from 'electron'
import { z } from 'zod'
import { getConfig } from '../config/ini'
import { readDbSnapshot } from '../db/spikeDb'
import { CASH_DRAWER_KICK, sampleReceipt } from '../hardware/escpos'
import { STANDARD_40X30, buildTspl, type LabelJob } from '../hardware/labels'
import { listPrinters, printLabelHtml } from '../hardware/printers'
import { sendRawBytes } from '../hardware/winspool'
import { getDeviceFingerprint } from '../licensing/fingerprint'
import { buildOfflineReport, revalidateReadOnly } from '../licensing/report'
import type { Result } from '../../src/shared/types/api'

const printerArg = z.string().trim().min(1, 'Choose a printer first')

// Code128 test label: internal-style barcode like the ones the WPF app generates (EZP000001).
const TEST_LABEL: LabelJob = { barcode: 'EZP000001', productName: 'Phase 0 test label', price: 12.5 }

async function toResult<T>(fn: () => T | Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function handle<A extends z.ZodType, T>(channel: string, schema: A, fn: (arg: z.infer<A>) => T | Promise<T>): void {
  ipcMain.handle(channel, (_event, raw: unknown) => toResult(() => fn(schema.parse(raw))))
}

function handleNoArg<T>(channel: string, fn: () => T | Promise<T>): void {
  ipcMain.handle(channel, () => toResult(fn))
}

export function registerSpikeHandlers(): void {
  handleNoArg('printers:list', listPrinters)

  handle('print:sampleReceipt', printerArg, (printer) => {
    const bytes = sampleReceipt({
      storeName: getConfig('StoreName', 'EZPos Store'),
      taxRate: getConfig('TaxRate', '6'),
      taxMode: getConfig('TaxMode', 'PerReceipt'),
      footer: getConfig('ReceiptFooter', 'Thank you, come again!'),
    })
    const r = sendRawBytes(printer, bytes, 'EZPos Sample Receipt')
    return { detail: `${r.bytesWritten}/${r.bytesRequested} bytes written to '${printer}'` }
  })

  handle('print:kickDrawer', printerArg, (printer) => {
    const r = sendRawBytes(printer, CASH_DRAWER_KICK, 'EZPos Drawer Kick')
    return { detail: `ESC p 0 25 250 sent (${r.bytesWritten} bytes) to '${printer}'` }
  })

  handle('print:labelHtml', printerArg, async (printer) => {
    await printLabelHtml(printer, TEST_LABEL, STANDARD_40X30)
    return { detail: `HTML label ${STANDARD_40X30.widthMm}x${STANDARD_40X30.heightMm} mm handed to '${printer}'` }
  })

  handle('print:labelTspl', printerArg, (printer) => {
    const tspl = buildTspl(TEST_LABEL, STANDARD_40X30)
    const r = sendRawBytes(printer, Buffer.from(tspl, 'ascii'), 'EZPos TSPL Label')
    return { detail: `TSPL (${r.bytesWritten} bytes) sent to '${printer}':\n${tspl}` }
  })

  handleNoArg('db:snapshot', readDbSnapshot)

  handleNoArg('device:fingerprint', () => {
    const f = getDeviceFingerprint()
    return {
      deviceId: f.deviceId,
      chosenAdapter: f.chosenAdapter,
      orderingAmbiguous: f.orderingAmbiguous,
      candidates: f.candidates.map((a) => ({ name: a.name, mac: a.mac, ifType: a.ifType, operStatus: a.operStatus })),
    }
  })

  handleNoArg('license:report', () => buildOfflineReport())
  handleNoArg('license:revalidate', () => revalidateReadOnly())
}
