// READ-ONLY access to the license files the WPF app writes under %ProgramData%\EZPos\.
// Ports FileLicenseStorage, the read half of TrialLicenseService and LicenseValidationCache.
// The spike deliberately has no write functions: opening this app must never alter license state
// that the WPF app (or a rollback to it) depends on.
import fs from 'node:fs'
import path from 'node:path'

export const GRACE_PERIOD_DAYS = 7
export const TRIAL_DURATION_DAYS = 30

export function dataDir(): string {
  return process.env.EZPOS_DATA_DIR ?? path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'EZPos')
}

function readTextIfExists(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

/** license.dat: the trimmed file content is the key. Null when absent or blank. */
export function readLicenseKey(dir = dataDir()): string | null {
  const content = readTextIfExists(path.join(dir, 'license.dat'))?.trim()
  return content ? content : null
}

/** Parses "KEY=value" lines; first '=' splits, same as the C# `line[prefix.Length..]` slicing. */
function readKeyValueFile(file: string): Map<string, string> | null {
  const text = readTextIfExists(file)
  if (text === null) return null
  const map = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf('=')
    if (idx > 0) map.set(line.slice(0, idx).toUpperCase(), line.slice(idx + 1).trim())
  }
  return map
}

// .NET DateTime.TryParse(Invariant, RoundtripKind): "…Z" is UTC; a bare "yyyy-MM-dd HH:mm:ss"
// (Inno Setup, AssumeLocal) is local time. V8's Date parser follows the same two rules.
function parseDate(value: string): Date | null {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export interface TrialInfo {
  fileFound: boolean
  installDate: Date | null
  expiryDate: Date | null
  isExpired: boolean | null
}

/** trial.dat is read only. The WPF TrialLicenseService would create it if missing; we just report that. */
export function readTrial(now = new Date(), dir = dataDir()): TrialInfo {
  const kv = readKeyValueFile(path.join(dir, 'trial.dat'))
  const raw = kv?.get('INSTALL_DATE')
  const installDate = raw ? parseDate(raw) : null
  if (!installDate) return { fileFound: kv !== null, installDate: null, expiryDate: null, isExpired: null }
  const expiryDate = new Date(installDate.getTime() + TRIAL_DURATION_DAYS * 86_400_000)
  return { fileFound: true, installDate, expiryDate, isExpired: now > expiryDate }
}

export interface ValidationCache {
  fileFound: boolean
  lastValidated: Date | null
  /** Masked: first/last 4 chars only, so the key never ends up in logs or the UI. */
  keyMasked: string | null
  statusValid: boolean
  /** Raw key, for comparison only. Never serialise this. */
  key: string | null
}

export function readValidationCache(dir = dataDir()): ValidationCache {
  const kv = readKeyValueFile(path.join(dir, 'license-cache.dat'))
  if (!kv) return { fileFound: false, lastValidated: null, keyMasked: null, statusValid: false, key: null }
  const lv = kv.get('LAST_VALIDATED')
  const key = kv.get('KEY') ?? null
  return {
    fileFound: true,
    lastValidated: lv ? parseDate(lv) : null,
    keyMasked: key ? maskKey(key) : null,
    statusValid: (kv.get('STATUS') ?? '').toLowerCase() === 'valid',
    key,
  }
}

/** LicenseValidationCache.IsWithinGracePeriod */
export function isWithinGracePeriod(key: string, cache: ValidationCache, now = new Date()): boolean {
  if (!cache.fileFound || !cache.statusValid || !cache.lastValidated || cache.key === null) return false
  if (cache.key.toLowerCase() !== key.toLowerCase()) return false
  return (now.getTime() - cache.lastValidated.getTime()) / 86_400_000 <= GRACE_PERIOD_DAYS
}

export function graceExpiresAt(cache: ValidationCache): Date | null {
  return cache.lastValidated ? new Date(cache.lastValidated.getTime() + GRACE_PERIOD_DAYS * 86_400_000) : null
}

export function maskKey(key: string): string {
  return key.length <= 8 ? '****' : `${key.slice(0, 4)}…${key.slice(-4)}`
}
