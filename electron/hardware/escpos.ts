// ESC/POS receipt builder for an 80 mm (42-column) thermal printer.
// Port of EZPos-System/src/Utilities/Helpers/EscPosDocument.cs, same bytes for the same input.
import { encodeCp437 } from './cp437'

const ESC_INIT = [0x1b, 0x40]
const ESC_ALIGN_LEFT = [0x1b, 0x61, 0x00]
const ESC_ALIGN_CENTER = [0x1b, 0x61, 0x01]
const ESC_BOLD_ON = [0x1b, 0x45, 0x01]
const ESC_BOLD_OFF = [0x1b, 0x45, 0x00]
const ESC_FONT_TALL = [0x1d, 0x21, 0x01]
const ESC_FONT_NORMAL = [0x1d, 0x21, 0x00]
const LF = [0x0a]
const CUT_PARTIAL = [0x1d, 0x56, 0x41, 0x03]
// ESC p m t1 t2 — pulse pin 2 (m=0), 25*2 ms on, 250*2 ms off. Standard RJ11 drawer kick.
// (The WPF app has no kick code; this is the de-facto standard sequence.)
export const CASH_DRAWER_KICK = Uint8Array.from([0x1b, 0x70, 0x00, 0x19, 0xfa])

const LINE_WIDTH = 42

export interface ReceiptLine {
  productName: string
  quantity: number
  unitPrice: number
}

export interface ReceiptData {
  saleId: number
  dateTime: Date
  lines: ReceiptLine[]
  subtotal: number
  tax: number
  roundingAdj: number
  total: number
  paymentMethod: string
  tendered: number
  change: number
}

export interface ReceiptConfig {
  storeName: string
  taxRate: string
  taxMode: string
  footer: string
}

const money = (n: number): string => `RM ${n.toFixed(2)}`

// "dd MMM yyyy  hh:mm tt" with English month names and AM/PM, matching the WPF output.
function formatDateTime(d: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const hours24 = d.getHours()
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}  ${pad(hours12)}:${pad(d.getMinutes())} ${hours24 < 12 ? 'AM' : 'PM'}`
}

class Builder {
  private readonly buf: number[] = []

  raw(bytes: number[]): this {
    this.buf.push(...bytes)
    return this
  }
  text(s: string): this {
    this.buf.push(...encodeCp437(s))
    return this
  }
  newLine(): this {
    return this.raw(LF)
  }
  center(s: string): this {
    return this.raw(ESC_ALIGN_CENTER).text(s).newLine().raw(ESC_ALIGN_LEFT)
  }
  centerTall(s: string): this {
    return this.raw(ESC_ALIGN_CENTER).raw(ESC_FONT_TALL).text(s).raw(ESC_FONT_NORMAL).newLine().raw(ESC_ALIGN_LEFT)
  }
  divider(): this {
    return this.text('-'.repeat(LINE_WIDTH)).newLine()
  }
  row(left: string, right: string, bold = false): this {
    if (bold) this.raw(ESC_BOLD_ON)
    const leftMax = LINE_WIDTH - right.length - 1
    const leftStr = left.length > leftMax ? left.slice(0, Math.max(0, leftMax)) : left.padEnd(leftMax)
    this.text(`${leftStr} ${right}`).newLine()
    if (bold) this.raw(ESC_BOLD_OFF)
    return this
  }
  toBytes(): Uint8Array {
    return Uint8Array.from(this.buf)
  }
}

export function buildReceipt(sale: ReceiptData, cfg: ReceiptConfig): Uint8Array {
  const taxLabel = cfg.taxMode === 'Fake' ? `Tax (${cfg.taxRate}%) *display` : `Tax (${cfg.taxRate}%)`
  const b = new Builder()

  b.raw(ESC_INIT).newLine()
  b.centerTall(cfg.storeName)
  b.center(`Sale #${String(sale.saleId).padStart(4, '0')}`)
  b.center(formatDateTime(sale.dateTime))
  b.divider()

  for (const line of sale.lines) {
    b.row(line.productName, money(line.unitPrice * line.quantity))
    b.text(`  ${line.quantity} x ${money(line.unitPrice)}`).newLine()
  }
  b.divider()

  b.row('Subtotal', money(sale.subtotal))
  b.row(taxLabel, money(sale.tax))
  if (sale.roundingAdj !== 0) {
    b.row('Rounding', `${sale.roundingAdj > 0 ? '+' : ''}${money(sale.roundingAdj)}`)
  }
  b.divider()
  b.row('TOTAL', money(sale.total), true)
  b.divider()

  b.row('Payment', sale.paymentMethod)
  if (sale.paymentMethod === 'Cash') {
    b.row('Tendered', money(sale.tendered))
    b.row('Change', money(sale.change), true)
  }

  b.newLine()
  b.center(cfg.footer)
  b.newLine().newLine().newLine()
  b.raw(CUT_PARTIAL)
  return b.toBytes()
}

/** A fixed sample so the test button prints something recognisable. */
export function sampleReceipt(cfg: ReceiptConfig): Uint8Array {
  return buildReceipt(
    {
      saleId: 1,
      dateTime: new Date(),
      lines: [
        { productName: 'Phase 0 spike item A', quantity: 2, unitPrice: 3.5 },
        { productName: 'Teh Tarik Special', quantity: 1, unitPrice: 4.2 },
      ],
      subtotal: 11.2,
      tax: 0.67,
      roundingAdj: 0.03,
      total: 11.9,
      paymentMethod: 'Cash',
      tendered: 20,
      change: 8.1,
    },
    cfg,
  )
}
