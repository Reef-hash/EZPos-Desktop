// License status resolution. Port of LicenseService.LoadAndValidate (+ MapStatus / BuildFailureInfo).
// Pure: takes the stored key, the cache and an optional API answer, and returns what the WPF app
// would show. No I/O here, so it is unit-testable against every branch.
import { isWithinGracePeriod, type ValidationCache } from './files'
import type { LicenseApiResponse } from './api'

export type LicenseStatus =
  | 'Valid'
  | 'Invalid'
  | 'Expired'
  | 'Missing'
  | 'NotActivated'
  | 'Revoked'
  | 'ProductMismatch'
  | 'DeviceMismatch'
  | 'SeatExceeded'

export interface LicenseInfo {
  status: LicenseStatus
  planName: string
  expiryDate: Date | null
  reasonCode: string
  clientAction: string
  apiMessage: string
  isFromGraceCache: boolean
  /** What the WPF app does next with this status (App.xaml.cs switch). */
  wpfBehaviour: 'opens normally' | 'shows activation window (LicenseRequiredWindow)' | 'shows expired window (TrialExpiredWindow)'
}

export function mapStatus(status: string): LicenseStatus {
  switch (status.trim().toLowerCase()) {
    case 'valid':
      return 'Valid'
    case 'expired':
      return 'Expired'
    case 'revoked':
      return 'Revoked'
    case 'product_mismatch':
      return 'ProductMismatch'
    case 'device_mismatch':
      return 'DeviceMismatch'
    case 'seat_exceeded':
      return 'SeatExceeded'
    default: // "not_found" and anything unknown
      return 'Invalid'
  }
}

function behaviour(status: LicenseStatus): LicenseInfo['wpfBehaviour'] {
  switch (status) {
    case 'Valid':
      return 'opens normally'
    case 'Missing':
    case 'Invalid':
    case 'NotActivated':
      return 'shows activation window (LicenseRequiredWindow)'
    default:
      return 'shows expired window (TrialExpiredWindow)'
  }
}

function make(partial: Omit<LicenseInfo, 'wpfBehaviour'>): LicenseInfo {
  return { ...partial, wpfBehaviour: behaviour(partial.status) }
}

const empty = { planName: '', expiryDate: null, reasonCode: '', clientAction: '', apiMessage: '', isFromGraceCache: false }

/**
 * @param api  the validate answer, or null when no API call was made. null is treated like "offline",
 *             which is how the WPF app behaves with no connectivity: grace cache decides.
 */
export function resolveLicense(key: string | null, cache: ValidationCache, api: LicenseApiResponse | null, now = new Date()): LicenseInfo {
  if (!key) return make({ ...empty, status: 'Missing' })

  if (api === null || api.isOffline) {
    return isWithinGracePeriod(key, cache, now)
      ? make({ ...empty, status: 'Valid', planName: 'Professional', apiMessage: 'Offline validation in grace period.', isFromGraceCache: true })
      : make({ ...empty, status: 'Expired', planName: 'Grace period expired', apiMessage: 'Offline validation grace period has expired.' })
  }

  if (api.isValid) {
    return make({
      status: 'Valid',
      planName: api.plan.trim() ? api.plan : 'Professional',
      expiryDate: api.expiresAt,
      reasonCode: api.reasonCode,
      clientAction: api.clientAction,
      apiMessage: api.message,
      isFromGraceCache: false,
    })
  }

  return make({
    status: mapStatus(api.status),
    planName: api.plan.trim() ? api.plan : '',
    expiryDate: api.expiresAt,
    reasonCode: api.reasonCode,
    clientAction: api.clientAction,
    apiMessage: api.message,
    isFromGraceCache: false,
  })
}
