// PC437 (OEM US) encoder. The WPF app uses Encoding.GetEncoding(437); Node has no built-in
// cp437, and pulling in iconv-lite for 128 code points isn't worth a dependency.

const HIGH_HALF =
  'ÇüéâäàåçêëèïîìÄÅ' +
  'ÉæÆôöòûùÿÖÜ¢£¥₧ƒ' +
  'áíóúñÑªº¿⌐¬½¼¡«»' +
  '░▒▓│┤╡╢╖╕╣║╗╝╜╛┐' +
  '└┴┬├─┼╞╟╚╔╩╦╠═╬╧' +
  '╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀' +
  'αßΓπΣσµτΦΘΩδ∞φε∩' +
  '≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ '

const REVERSE = new Map<string, number>()
Array.from(HIGH_HALF).forEach((ch, i) => REVERSE.set(ch, 0x80 + i))

const REPLACEMENT = 0x3f // '?', same as .NET's default encoder fallback

export function encodeCp437(text: string): number[] {
  const out: number[] = []
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    if (code < 0x80) out.push(code)
    else out.push(REVERSE.get(ch) ?? REPLACEMENT)
  }
  return out
}
