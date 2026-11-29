import { describe, expect, it } from 'vitest'
import { encodeCp437 } from '../electron/hardware/cp437'
import { CODE128_PATTERNS, code128Values, code128Widths } from '../electron/hardware/code128'
import { CASH_DRAWER_KICK, buildReceipt, type ReceiptConfig, type ReceiptData } from '../electron/hardware/escpos'
import { STANDARD_40X30, buildLabelHtml, buildTspl } from '../electron/hardware/labels'

const cfg: ReceiptConfig = { storeName: 'EZPos Store', taxRate: '6', taxMode: 'PerReceipt', footer: 'Thank you, come again!' }
const sale: ReceiptData = {
  saleId: 7,
  dateTime: new Date(2026, 10, 28, 14, 5),
  lines: [{ productName: 'Teh Tarik', quantity: 2, unitPrice: 3.5 }],
  subtotal: 7,
  tax: 0.42,
  roundingAdj: 0,
  total: 7.42,
  paymentMethod: 'Cash',
  tendered: 10,
  change: 2.58,
}

const asText = (b: Uint8Array): string => Buffer.from(b).toString('latin1')

describe('cp437', () => {
  it('passes ASCII through and maps box-drawing / accented characters', () => {
    expect(encodeCp437('Abc 1')).toEqual([0x41, 0x62, 0x63, 0x20, 0x31])
    expect(encodeCp437('é')).toEqual([0x82])
    expect(encodeCp437('█')).toEqual([0xdb])
    expect(encodeCp437('■')).toEqual([0xfe])
  })
  it('replaces unmappable characters with ?', () => {
    expect(encodeCp437('語')).toEqual([0x3f])
  })
})

describe('escpos receipt', () => {
  const bytes = buildReceipt(sale, cfg)
  it('starts with ESC @ + LF and ends with a partial cut', () => {
    expect([...bytes.slice(0, 3)]).toEqual([0x1b, 0x40, 0x0a])
    expect([...bytes.slice(-4)]).toEqual([0x1d, 0x56, 0x41, 0x03])
  })
  it('keeps every data row at exactly 42 columns', () => {
    const rows = asText(bytes).split('\n').filter((l) => l.includes('RM '))
    const priced = rows.filter((l) => /Subtotal|TOTAL|Tendered/.test(l)).map((l) => l.replace(/[\x1b\x1d][\s\S]{2}|[\x00-\x1f]/g, '').length)
    expect(priced.length).toBeGreaterThan(0)
    for (const len of priced) expect(len).toBe(42)
  })
  it('contains sale number, tax label and cash change; omits tender rows for non-cash', () => {
    const text = asText(bytes)
    expect(text).toContain('Sale #0007')
    expect(text).toContain('Tax (6%)')
    expect(text).toContain('Change')
    expect(asText(buildReceipt({ ...sale, paymentMethod: 'Card' }, cfg))).not.toContain('Tendered')
  })
  it('labels display-only tax in Fake mode', () => {
    expect(asText(buildReceipt(sale, { ...cfg, taxMode: 'Fake' }))).toContain('Tax (6%) *display')
  })
  it('drawer kick is ESC p 0 25 250', () => {
    expect([...CASH_DRAWER_KICK]).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa])
  })
})

describe('code128', () => {
  it('every symbol pattern is 11 modules (stop is 13)', () => {
    expect(CODE128_PATTERNS).toHaveLength(107)
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = [...p].reduce((a, c) => a + Number(c), 0)
      expect(sum, `symbol ${i}`).toBe(i === 106 ? 13 : 11)
    })
  })
  it('computes the checksum for the Wikipedia example under start B', () => {
    // Wikipedia's "PJJ123C" example uses start A (checksum 54); under start B the weighted sum is 878+1 -> 55.
    expect(code128Values('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106])
  })
  it('uses subset C for even-length digit strings', () => {
    expect(code128Values('123456')).toEqual([105, 12, 34, 56, (105 + 12 + 34 * 2 + 56 * 3) % 103, 106])
  })
  it('EZP000001 renders 11 modules per symbol + 2 for the stop bar', () => {
    const symbols = 1 + 9 + 1 // start + 9 chars + checksum
    expect(code128Widths('EZP000001').reduce((a, b) => a + b, 0)).toBe(symbols * 11 + 13)
  })
  it('rejects characters outside subset B', () => {
    expect(() => code128Values('é')).toThrow()
  })
})

describe('labels', () => {
  const job = { barcode: 'EZP000001', productName: 'Test <item>', price: 12.5 }
  it('HTML sets the @page size to the label and escapes the name', () => {
    const html = buildLabelHtml(job, STANDARD_40X30)
    expect(html).toContain('size: 40mm 30mm')
    expect(html).toContain('Test &lt;item&gt;')
    expect(html).toContain('RM 12.50')
    expect(html).toContain('<svg')
  })
  it('TSPL declares size, gap, barcode 128 and PRINT', () => {
    const t = buildTspl(job, STANDARD_40X30)
    expect(t).toContain('SIZE 40 mm,30 mm\r\n')
    expect(t).toMatch(/BARCODE \d+,12,"128",\d+,0,0,\d,\d,"EZP000001"/)
    expect(t).toMatch(/PRINT 1,1\r\n$/)
  })
  it('TSPL barcode fits inside the 320-dot label width', () => {
    const m = buildTspl(job, STANDARD_40X30).match(/BARCODE (\d+),12,"128",\d+,0,0,(\d),/)!
    const modules = code128Widths('EZP000001').reduce((a, b) => a + b, 0)
    expect(Number(m[1]) + modules * Number(m[2])).toBeLessThanOrEqual(320)
  })
  it('TSPL strips quotes and non-ASCII so the command stream cannot break', () => {
    const t = buildTspl({ ...job, productName: 'A"B é' }, STANDARD_40X30)
    expect(t).toContain('"A\'B ?"')
  })
})
