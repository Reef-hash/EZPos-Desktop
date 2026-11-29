// Printer enumeration + silent HTML label printing through the Windows driver.
import { BrowserWindow } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getDefaultPrinterName } from './winspool'
import { STANDARD_40X30, buildLabelHtml, mmToPx, type LabelJob, type LabelTemplate } from './labels'

export interface PrinterSummary {
  name: string
  displayName: string
  description: string
  isDefault: boolean
}

export async function listPrinters(): Promise<PrinterSummary[]> {
  // Any live webContents can enumerate; the main window may not exist yet in self-test mode.
  const existing = BrowserWindow.getAllWindows()[0]
  const temp = existing ? null : hiddenWindow()
  let printers: Electron.PrinterInfo[]
  try {
    printers = await (existing ?? temp!).webContents.getPrintersAsync()
  } finally {
    temp?.destroy()
  }
  const defaultName = getDefaultPrinterName()
  return printers.map((p) => ({
    name: p.name,
    displayName: p.displayName,
    description: p.description,
    isDefault: p.name === defaultName,
  }))
}

/** Temp file rather than a data: URL: no URL-length limit once real label templates grow. */
function writeTempHtml(html: string): string {
  const file = path.join(os.tmpdir(), `ezpos-label-${process.pid}-${Date.now()}.html`)
  fs.writeFileSync(file, html, "utf8")
  return file
}

function hiddenWindow(): BrowserWindow {
  return new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
}

/**
 * Renders the label as HTML in a hidden window and prints it silently to `deviceName`.
 * Resolves only after Chromium reports success/failure for the job; "success" here means the job
 * was handed to the spooler — it says nothing about the physical label (size/quality is judged by eye).
 */
export async function printLabelHtml(deviceName: string, job: LabelJob, template: LabelTemplate, copies = 1): Promise<void> {
  const win = hiddenWindow()
  let tmp: string | null = null
  try {
    tmp = writeTempHtml(buildLabelHtml(job, template))
    await win.loadFile(tmp)

    await new Promise<void>((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          deviceName,
          printBackground: true,
          copies,
          margins: { marginType: 'none' },
          // Electron wants microns for custom page sizes.
          pageSize: { width: Math.round(template.widthMm * 1000), height: Math.round(template.heightMm * 1000) },
        },
        (success, failureReason) => (success ? resolve() : reject(new Error(`Label print failed: ${failureReason || 'unknown reason'}`))),
      )
    })
  } finally {
    win.destroy()
    if (tmp) fs.rmSync(tmp, { force: true })
  }
}

/**
 * Dry run of the HTML strategy: renders the label to PDF/PNG instead of a printer, so the page size and
 * page count can be checked without wasting a label. A page count above 1 would mean a blank label ejects.
 */
export async function renderLabelPreview(
  job: LabelJob = { barcode: 'EZP000001', productName: 'Phase 0 test label', price: 12.5 },
  template: LabelTemplate = STANDARD_40X30,
): Promise<{ pdfPages: number; pdfMediaBoxPt: number[]; expectedPt: number[]; pngPath: string }> {
  const win = new BrowserWindow({
    show: false,
    useContentSize: true,
    // 4x so the PNG is legible; the PDF check below is unaffected (zoom does not change @page size).
    width: Math.ceil(mmToPx(template.widthMm) * 4),
    height: Math.ceil(mmToPx(template.heightMm) * 4),
    webPreferences: { sandbox: true },
  })
  let tmp: string | null = null
  try {
    tmp = writeTempHtml(buildLabelHtml(job, template))
    await win.loadFile(tmp)
    win.webContents.setZoomFactor(4)
    await new Promise((r) => setTimeout(r, 200))
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    })
    const text = pdf.toString('latin1')
    const pdfPages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length
    const box = /\/MediaBox\s*\[\s*([\d.\s-]+)\]/.exec(text)?.[1]?.trim().split(/\s+/).map(Number) ?? []
    const png = (await win.webContents.capturePage()).toPNG()
    const pngPath = path.join(os.tmpdir(), 'ezpos-label-preview.png')
    fs.writeFileSync(pngPath, png)
    const pt = (mm: number): number => Math.round((mm / 25.4) * 72 * 10) / 10
    return { pdfPages, pdfMediaBoxPt: box, expectedPt: [0, 0, pt(template.widthMm), pt(template.heightMm)], pngPath }
  } finally {
    win.destroy()
    if (tmp) fs.rmSync(tmp, { force: true })
  }
}
