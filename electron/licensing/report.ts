// Assembles the license status the WPF app would show, from files on disk (+ optionally the API).
import os from 'node:os'
import { getDeviceFingerprint } from './fingerprint'
import { readLicenseApiUrl, validateLicense, wakeUp, type LicenseApiResponse } from './api'
import {
  dataDir,
  graceExpiresAt,
  isWithinGracePeriod,
  maskKey,
  readLicenseKey,
  readTrial,
  readValidationCache,
  GRACE_PERIOD_DAYS,
} from './files'
import { resolveLicense, type LicenseInfo } from './status'

export interface LicenseReport {
  dataDir: string
  deviceId: string
  keyPresent: boolean
  keyMasked: string | null
  cache: { found: boolean; lastValidated: string | null; keyMatches: boolean | null; graceExpiresAt: string | null; withinGrace: boolean }
  trial: { fileFound: boolean; installDate: string | null; expiryDate: string | null; isExpired: boolean | null; note: string }
  apiUrl: string
  /** Status from files only — what the WPF app shows with no network. */
  offlineStatus: LicenseInfo
  /** Present only after an explicit read-only revalidate. */
  online: { status: LicenseInfo; httpOutcome: 'valid' | 'rejected' | 'offline'; rawStatus: string; serverMessage: string; wokeBackend: boolean } | null
  machine: string
}

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null)

export function buildOfflineReport(now = new Date()): LicenseReport {
  const key = readLicenseKey()
  const cache = readValidationCache()
  const trial = readTrial(now)
  return {
    dataDir: dataDir(),
    deviceId: getDeviceFingerprint().deviceId,
    keyPresent: key !== null,
    keyMasked: key ? maskKey(key) : null,
    cache: {
      found: cache.fileFound,
      lastValidated: iso(cache.lastValidated),
      keyMatches: key && cache.key ? key.toLowerCase() === cache.key.toLowerCase() : null,
      graceExpiresAt: iso(graceExpiresAt(cache)),
      withinGrace: key ? isWithinGracePeriod(key, cache, now) : false,
    },
    trial: {
      fileFound: trial.fileFound,
      installDate: iso(trial.installDate),
      expiryDate: iso(trial.expiryDate),
      isExpired: trial.isExpired,
      note: `TrialLicenseService is not wired into WPF App.xaml.cs (LicenseService is). Shown for compatibility only; the WPF app would create trial.dat if absent, this app never writes it. Grace period = ${GRACE_PERIOD_DAYS} days.`,
    },
    apiUrl: readLicenseApiUrl(),
    offlineStatus: resolveLicense(key, cache, null, now),
    online: null,
    machine: os.hostname(),
  }
}

/**
 * Read-only revalidation: one POST to the validate endpoint. Does NOT write the validation cache,
 * does NOT activate, does NOT touch license.dat — so the WPF app's state is untouched.
 */
export async function revalidateReadOnly(now = new Date()): Promise<LicenseReport> {
  const report = buildOfflineReport(now)
  const key = readLicenseKey()
  if (!key) return report

  let api: LicenseApiResponse = await validateLicense(report.apiUrl, key, report.deviceId)
  let woke = false
  if (api.isOffline) {
    // Same as LicenseService.LoadAndValidate: a sleeping free-tier backend looks like "no internet",
    // so ping /health for up to 25 s and retry once before trusting the offline answer.
    woke = await wakeUp(report.apiUrl)
    if (woke) api = await validateLicense(report.apiUrl, key, report.deviceId)
  }
  const status = resolveLicense(key, readValidationCache(), api, now)
  report.online = {
    status,
    httpOutcome: api.isOffline ? 'offline' : api.isValid ? 'valid' : 'rejected',
    rawStatus: api.status || '(none)',
    serverMessage: api.message,
    wokeBackend: woke,
  }
  return report
}
