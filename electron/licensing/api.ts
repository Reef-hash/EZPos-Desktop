// Port of LicenseApiClient — VALIDATE ONLY.
// There is intentionally no activate() here: activation binds a key to a device (consumes a seat)
// and the Phase 0 spike must not change server state. validate is what the WPF app calls on every
// launch, so it is the read-only revalidation path.
import { getConfig } from '../config/ini'
import { dataDir } from './files'

export const DEFAULT_LICENSE_API_URL = 'https://ezpos-landing.onrender.com'
const VALIDATE_TIMEOUT_MS = 8_000

export interface LicenseApiResponse {
  isValid: boolean
  isOffline: boolean
  message: string
  decision: string
  status: string
  reasonCode: string
  clientAction: string
  product: string
  plan: string
  expiresAt: Date | null
}

const blank = (over: Partial<LicenseApiResponse>): LicenseApiResponse => ({
  isValid: false,
  isOffline: false,
  message: '',
  decision: '',
  status: '',
  reasonCode: '',
  clientAction: '',
  product: '',
  plan: '',
  expiresAt: null,
  ...over,
})

/** App:LicenseApiUrl from config.ini (same "key=value" format ConfigHelper reads), else the WPF default. */
export function readLicenseApiUrl(dir = dataDir()): string {
  return getConfig('App:LicenseApiUrl', DEFAULT_LICENSE_API_URL, dir) || DEFAULT_LICENSE_API_URL
}

const MESSAGES: Record<string, string> = {
  device_mismatch: 'This key is already bound to another device. Request a transfer from support.',
  seat_exceeded: 'Seat/device limit reached. Release another device or upgrade your plan.',
  expired: 'This license key has expired. Please renew your subscription.',
  revoked: 'This license has been revoked. Please contact support.',
  product_mismatch: 'This key is for a different product. Please use an EZPos license key.',
  not_found: 'License key not found. Please check your key and try again.',
}

/** System.Text.Json web defaults: property names are case-insensitive. */
function pick(obj: Record<string, unknown>, name: string): unknown {
  const lower = name.toLowerCase()
  const k = Object.keys(obj).find((x) => x.toLowerCase() === lower)
  return k === undefined ? undefined : obj[k]
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** LicenseApiResponse.Normalize() */
export function parseResponse(body: unknown): LicenseApiResponse | null {
  if (typeof body !== 'object' || body === null) return null
  const o = body as Record<string, unknown>
  const r = blank({
    isValid: pick(o, 'isValid') === true,
    message: str(pick(o, 'message')),
    decision: str(pick(o, 'decision')),
    status: str(pick(o, 'status')),
    reasonCode: str(pick(o, 'reasonCode')),
    clientAction: str(pick(o, 'clientAction')),
    product: str(pick(o, 'product')),
    plan: str(pick(o, 'plan')),
  })
  const exp = pick(o, 'expiresAt')
  r.expiresAt = typeof exp === 'string' && !Number.isNaN(Date.parse(exp)) ? new Date(exp) : null

  const status = r.status.trim().toLowerCase()
  if (status) r.isValid = status === 'valid' || r.decision.toLowerCase() === 'allow'
  if (!r.message.trim()) r.message = str(pick(o, 'error'))
  if (!r.message.trim()) r.message = MESSAGES[status] ?? (r.isValid ? 'License is valid.' : 'License validation failed.')
  return r
}

async function post(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(VALIDATE_TIMEOUT_MS),
  })
}

async function readParsed(res: Response, unavailable: string): Promise<LicenseApiResponse> {
  if (!res.ok) return blank({ message: 'Server returned an error.' })
  return parseResponse(await res.json()) ?? blank({ message: unavailable })
}

/**
 * GET {base}/health every ~2 s until it answers 2xx or `budgetMs` runs out. Wakes a sleeping
 * free-tier backend; read-only. Port of LicenseApiClient.WakeUpAsync (the WPF app gives it 25 s
 * during startup validation). Fails fast on "connection refused" / DNS failure like the C# code.
 */
export async function wakeUp(baseUrl: string, budgetMs = 25_000): Promise<boolean> {
  const url = `${baseUrl.replace(/\/+$/, '')}/health`
  const deadline = Date.now() + budgetMs
  let firstAttempt = true
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(Math.min(8_000, Math.max(1_000, deadline - Date.now()))) })
      if (res.ok) return true
      firstAttempt = false
    } catch (err) {
      const cause = (err as { cause?: { code?: string } }).cause?.code ?? ''
      const dead = cause === 'ECONNREFUSED' || cause === 'ENOTFOUND'
      if (dead && firstAttempt) return false
      firstAttempt = false
    }
    await new Promise((r) => setTimeout(r, 2_000))
  }
  return false
}

/**
 * V1 validate first, legacy validate if V1 is 404/405. Never throws: network failures and timeouts
 * come back as isOffline (not an invalid key), exactly like the C# client.
 */
export async function validateLicense(baseUrl: string, key: string, deviceId: string): Promise<LicenseApiResponse> {
  const base = baseUrl.replace(/\/+$/, '')
  try {
    const v1 = await post(`${base}/api/v1/licensing/validate`, { licenseKey: key, product: 'ezpos', deviceId })
    if (v1.status !== 404 && v1.status !== 405) return await readParsed(v1, 'Validation response unavailable.')

    const legacy = await post(`${base}/api/licenses/validate`, { LicenseKey: key, DeviceId: deviceId, Product: 'ezpos' })
    return await readParsed(legacy, 'Legacy validation response unavailable.')
  } catch (err) {
    // fetch rejects with TypeError (network) or TimeoutError/AbortError — all mean "could not reach the server".
    return blank({ isOffline: true, message: err instanceof Error ? err.message : String(err) })
  }
}
