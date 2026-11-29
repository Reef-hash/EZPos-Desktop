// Minimal Code 128 encoder (subsets B and C). Produces module widths for SVG rendering and the
// value sequence used by the self-check test. Barcode lib choice is deferred to Phase 2; the spike
// only needs "a correct Code128 on a label", so this avoids a dependency.

// Bar/space widths for symbol values 0..106 (106 = stop, 7 elements; all others 6 elements = 11 modules).
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
] as const

const START_B = 104
const START_C = 105
const STOP = 106

export class Code128Error extends Error {}

/** Symbol values (start, data..., checksum, stop) for `text`. */
export function code128Values(text: string): number[] {
  if (text.length === 0) throw new Code128Error('Barcode text is empty.')

  const numeric = /^\d+$/.test(text) && text.length >= 4 && text.length % 2 === 0
  const values: number[] = []

  if (numeric) {
    values.push(START_C)
    for (let i = 0; i < text.length; i += 2) values.push(Number(text.slice(i, i + 2)))
  } else {
    values.push(START_B)
    for (const ch of text) {
      const code = ch.charCodeAt(0)
      if (code < 32 || code > 126) throw new Code128Error(`Character '${ch}' cannot be encoded in Code 128 subset B.`)
      values.push(code - 32)
    }
  }

  let sum = values[0]!
  for (let i = 1; i < values.length; i++) sum += values[i]! * i
  values.push(sum % 103, STOP)
  return values
}

/** Alternating bar/space widths in modules, starting with a bar. */
export function code128Widths(text: string): number[] {
  return code128Values(text).flatMap((v) => Array.from(PATTERNS[v]!, Number))
}

export function totalModules(text: string): number {
  return code128Widths(text).reduce((a, b) => a + b, 0)
}

export const CODE128_PATTERNS = PATTERNS

/** SVG markup with `quietModules` of white space each side. Width/height are CSS-sized by the caller. */
export function code128Svg(text: string, heightPx: number, widthPx: number, quietModules = 10): string {
  const widths = code128Widths(text)
  const total = widths.reduce((a, b) => a + b, 0) + quietModules * 2
  let x = quietModules
  const bars: string[] = []
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="1"/>`)
    x += w
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" ` +
    `viewBox="0 0 ${total} 1" preserveAspectRatio="none" shape-rendering="crispEdges">` +
    `<g fill="#000">${bars.join('')}</g></svg>`
  )
}
