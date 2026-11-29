// Label rendering for the Xprinter XP-365B, two strategies:
//   1. HTML  -> printed silently through the Windows driver (webContents.print)
//   2. TSPL  -> raw command bytes through winspool (bypasses the driver's page-size handling)
// Layout mirrors LabelPrintService.BuildLabelCanvas (96 dpi CSS px == WPF device-independent px).
import { code128Svg, totalModules } from './code128'

export interface LabelTemplate {
  name: string
  widthMm: number
  heightMm: number
  showBarcode: boolean
  showName: boolean
  showPrice: boolean
  barcodeHeightPct: number
  fontSizeName: number
  fontSizePrice: number
}

export interface LabelJob {
  barcode: string
  productName: string
  price: number
}

// "Standard 40x30" from %ProgramData%\EZPos\label-templates.json.
export const STANDARD_40X30: LabelTemplate = {
  name: 'Standard 40x30',
  widthMm: 40,
  heightMm: 30,
  showBarcode: true,
  showName: true,
  showPrice: true,
  barcodeHeightPct: 0.5,
  fontSizeName: 8,
  fontSizePrice: 10,
}

const MM_PER_INCH = 25.4
const PX_PER_INCH = 96

export const mmToPx = (mm: number): number => (mm / MM_PER_INCH) * PX_PER_INCH

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** One label per page; @page size matches the label so the driver gets the right media size. */
export function buildLabelHtml(job: LabelJob, t: LabelTemplate): string {
  const widthPx = mmToPx(t.widthMm)
  const heightPx = mmToPx(t.heightMm)
  const barcodeH = heightPx * t.barcodeHeightPct

  const barcode = t.showBarcode ? `<div class="bc">${code128Svg(job.barcode, barcodeH, widthPx - 4)}</div>` : ''
  const name = t.showName ? `<div class="name">${escapeHtml(job.productName)}</div>` : ''
  const price = t.showPrice ? `<div class="price">RM ${job.price.toFixed(2)}</div>` : ''

  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: ${t.widthMm}mm ${t.heightMm}mm; margin: 0 }
html, body { margin: 0; padding: 0; background: #fff; overflow: hidden }
.label { width: ${t.widthMm}mm; height: ${t.heightMm}mm; overflow: hidden; box-sizing: border-box; padding-top: 2px; font-family: Arial, sans-serif; text-align: center }
.label + .label { break-before: page } /* page break BETWEEN labels only: a trailing break would eject a blank label */
.bc { margin: 0 2px; height: ${barcodeH}px; line-height: 0 }
.name { font-size: ${t.fontSizeName}px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.price { font-size: ${t.fontSizePrice}px; font-weight: bold; margin-top: 2px }
</style></head><body><div class="label">${barcode}${name}${price}</div></body></html>`
}

// ── TSPL ────────────────────────────────────────────────────────────────────

const DOTS_PER_MM_203DPI = 8

/** TSPL strings are double-quoted; strip quotes/non-ASCII rather than risk breaking the command stream. */
const tsplSafe = (s: string): string => s.replace(/[^\x20-\x7e]/g, '?').replace(/"/g, "'")

/** TSPL program printing `copies` of one label at 203 dpi. Returned as text; send as ASCII bytes. */
export function buildTspl(job: LabelJob, t: LabelTemplate, copies = 1, gapMm = 2): string {
  const widthDots = Math.round(t.widthMm * DOTS_PER_MM_203DPI)
  const heightDots = Math.round(t.heightMm * DOTS_PER_MM_203DPI)

  // Largest narrow-bar width (1..3 dots) that still fits with ~4 mm side margins.
  const modules = totalModules(job.barcode) + 20 // + quiet zones
  const usable = widthDots - 2 * 4 * DOTS_PER_MM_203DPI
  const narrow = Math.max(1, Math.min(3, Math.floor(usable / modules)))
  const barcodeWidth = (modules - 20) * narrow
  const barcodeX = Math.max(0, Math.floor((widthDots - barcodeWidth) / 2))

  const barcodeHeight = Math.round(heightDots * t.barcodeHeightPct * 0.9)
  const lines = [`SIZE ${t.widthMm} mm,${t.heightMm} mm`, `GAP ${gapMm} mm,0 mm`, 'DIRECTION 1', 'CLS']

  let y = 12
  if (t.showBarcode) {
    // BARCODE x,y,"type",height,human_readable,rotation,narrow,wide,"content"
    lines.push(`BARCODE ${barcodeX},${y},"128",${barcodeHeight},0,0,${narrow},${narrow * 2},"${tsplSafe(job.barcode)}"`)
    y += barcodeHeight + 8
  }
  if (t.showName) {
    lines.push(`TEXT ${DOTS_PER_MM_203DPI * 2},${y},"2",0,1,1,"${tsplSafe(job.productName).slice(0, 24)}"`)
    y += 28
  }
  if (t.showPrice) {
    lines.push(`TEXT ${DOTS_PER_MM_203DPI * 2},${y},"3",0,1,1,"RM ${job.price.toFixed(2)}"`)
  }
  lines.push(`PRINT ${Math.max(1, copies)},1`)
  return lines.join('\r\n') + '\r\n'
}
