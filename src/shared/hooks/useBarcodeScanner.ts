import { useEffect, useRef } from 'react'
import { createScanDetector } from '../lib/scanDetector'

export function useBarcodeScanner(onScan: (barcode: string) => void, enabled = true): void {
  const onScanRef = useRef(onScan)
  useEffect(() => {
    onScanRef.current = onScan
  })

  useEffect(() => {
    if (!enabled) return
    const detect = createScanDetector()
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // e.timeStamp is when the key arrived, so a busy render does not stretch the measured gaps.
      const code = detect(e.key, e.timeStamp)
      if (!code) return
      // Stop the scanner's Enter from submitting a form or pressing the focused button.
      e.preventDefault()
      e.stopPropagation()
      onScanRef.current(code)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [enabled])
}
