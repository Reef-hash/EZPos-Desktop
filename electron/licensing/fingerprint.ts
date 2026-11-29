// Port of EZPos-System/src/Infrastructure/Licensing/DeviceFingerprint.cs.
//
// Algorithm (must stay byte-compatible, or every activated client loses its license):
//   1. adapters that are Up, not Loopback, not Tunnel
//   2. OrderBy(Name) — .NET default string comparer == culture-sensitive comparison
//   3. first adapter whose MAC string is non-empty (uppercase hex, no separators)
//   4. SHA256(UTF8(mac)) -> uppercase hex -> first 16 chars; "UNKNOWN-DEVICE" when none qualify
import { createHash } from 'node:crypto'
import { IF_TYPE_LOOPBACK, IF_TYPE_TUNNEL, OPER_STATUS_UP, readAdapters, type NetAdapter } from './netAdapters'

const UNKNOWN_DEVICE = 'UNKNOWN-DEVICE'

export interface FingerprintResult {
  deviceId: string
  /** The MAC that was hashed. Diagnostic only — never send this to a server. */
  chosenMac: string
  chosenAdapter: string | null
  /** Adapters that passed the filter, in the order the algorithm ranks them. */
  candidates: NetAdapter[]
  /**
   * True when culture-aware and ordinal ordering disagree on the winner. That is the case where the
   * Node result could differ from the .NET result on a machine with another culture / ICU vs NLS.
   */
  orderingAmbiguous: boolean
}

function qualifies(a: NetAdapter): boolean {
  return a.operStatus === OPER_STATUS_UP && a.ifType !== IF_TYPE_LOOPBACK && a.ifType !== IF_TYPE_TUNNEL
}

function rank(adapters: NetAdapter[], compare: (a: string, b: string) => number): NetAdapter[] {
  // Array.prototype.sort is stable (ES2019), like LINQ OrderBy.
  return adapters.filter(qualifies).sort((x, y) => compare(x.name, y.name))
}

export function hashMac(mac: string): string {
  return createHash('sha256').update(mac, 'utf8').digest('hex').toUpperCase().slice(0, 16)
}

export function computeFingerprint(adapters: NetAdapter[], locale?: string): FingerprintResult {
  const collator = new Intl.Collator(locale)
  const ranked = rank(adapters, (a, b) => collator.compare(a, b))
  const chosen = ranked.find((a) => a.mac.length > 0) ?? null

  const ordinalChosen = rank(adapters, (a, b) => (a < b ? -1 : a > b ? 1 : 0)).find((a) => a.mac.length > 0) ?? null
  const mac = chosen?.mac ?? UNKNOWN_DEVICE

  return {
    deviceId: hashMac(mac),
    chosenMac: mac,
    chosenAdapter: chosen?.name ?? null,
    candidates: ranked,
    orderingAmbiguous: (chosen?.mac ?? null) !== (ordinalChosen?.mac ?? null),
  }
}

export function getDeviceFingerprint(): FingerprintResult {
  return computeFingerprint(readAdapters())
}

// Re-exported for the side-by-side comparison script (scripts/compare-fingerprint.mjs).
export { readAdapters }
