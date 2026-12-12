import { describe, expect, it } from 'vitest'
import { createScanDetector } from '../src/shared/lib/scanDetector'

/** Types `text` then Enter with a fixed gap between keys; returns what the Enter produced. */
function type(text: string, gap: number, detect = createScanDetector()): string | null {
  let t = 1000
  for (const c of text) detect(c, (t += gap))
  return detect('Enter', t + gap)
}

describe('scan detector', () => {
  it('accepts a long barcode from a slower scanner', () => {
    expect(type('9556001234567', 25)).toBe('9556001234567')
  })

  it('ignores typing, and very short bursts', () => {
    expect(type('9556001234567', 120)).toBeNull()
    expect(type('ab', 10)).toBeNull()
  })

  it('does not join earlier typing onto a scan', () => {
    const detect = createScanDetector()
    detect('x', 100)
    expect(type('EZP000001', 10, detect)).toBe('EZP000001')
  })

  it('ignores Shift between characters', () => {
    const detect = createScanDetector()
    let t = 1000
    for (const k of ['Shift', 'E', 'Shift', 'Z', 'P', '1']) detect(k, (t += 10))
    expect(detect('Enter', t + 10)).toBe('EZP1')
  })
})
