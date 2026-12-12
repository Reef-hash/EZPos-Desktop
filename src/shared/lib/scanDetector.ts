// Tells a keyboard-wedge scanner from a person typing: a scanner sends characters in a fast, even burst
// and ends with Enter.
//
// The WPF app capped the whole burst at 150 ms, which drops a 13-digit EAN from a scanner sending one
// character every 15 ms. The cap here is per character, so long barcodes are not penalised.
const MAX_GAP_MS = 60
const MAX_AVERAGE_GAP_MS = 35
const MIN_LENGTH = 3

/** Feed every key with its time. Returns the barcode when an Enter completes a scan, otherwise null. */
export function createScanDetector(): (key: string, timeMs: number) => string | null {
  let buffer = ''
  let first = 0
  let last = 0

  return (key, time) => {
    if (key === 'Enter') {
      const code = buffer.trim()
      const isScan = code.length >= MIN_LENGTH && time - last <= MAX_GAP_MS && (last - first) / (buffer.length - 1) <= MAX_AVERAGE_GAP_MS
      buffer = ''
      return isScan ? code : null
    }
    // Shift and other named keys are sent between characters by some scanners; ignore them.
    if (key.length !== 1) return null
    if (time - last > MAX_GAP_MS) buffer = ''
    if (!buffer) first = time
    buffer += key
    last = time
    return null
  }
}
