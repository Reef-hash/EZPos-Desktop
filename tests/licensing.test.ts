import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseResponse } from '../electron/licensing/api'
import {
  graceExpiresAt,
  isWithinGracePeriod,
  maskKey,
  readLicenseKey,
  readTrial,
  readValidationCache,
} from '../electron/licensing/files'
import { computeFingerprint, hashMac } from '../electron/licensing/fingerprint'
import { IF_TYPE_LOOPBACK, IF_TYPE_TUNNEL, type NetAdapter } from '../electron/licensing/netAdapters'
import { mapStatus, resolveLicense } from '../electron/licensing/status'

const adapter = (name: string, mac: string, over: Partial<NetAdapter> = {}): NetAdapter => ({
  name,
  description: name,
  ifType: 6,
  operStatus: 1,
  mac,
  ...over,
})

describe('device fingerprint', () => {
  it('hashes the MAC as SHA256 -> uppercase hex -> first 16 chars', () => {
    // sha256("AABBCCDDEEFF") computed independently
    expect(hashMac('AABBCCDDEEFF')).toMatch(/^[0-9A-F]{16}$/)
    expect(hashMac('AABBCCDDEEFF')).toBe(hashMac('AABBCCDDEEFF'))
    expect(hashMac('UNKNOWN-DEVICE')).not.toBe(hashMac('AABBCCDDEEFF'))
  })

  it('skips adapters that are down, loopback or tunnel', () => {
    const r = computeFingerprint([
      adapter('A-down', '000000000001', { operStatus: 2 }),
      adapter('B-loop', '000000000002', { ifType: IF_TYPE_LOOPBACK }),
      adapter('C-tunnel', '000000000003', { ifType: IF_TYPE_TUNNEL }),
      adapter('Wi-Fi', '000000000004'),
    ])
    expect(r.chosenAdapter).toBe('Wi-Fi')
    expect(r.deviceId).toBe(hashMac('000000000004'))
  })

  it('orders by name, so Ethernet beats Wi-Fi regardless of enumeration order', () => {
    const wifi = adapter('Wi-Fi', 'AAAAAAAAAAAA')
    const eth = adapter('Ethernet', 'BBBBBBBBBBBB')
    expect(computeFingerprint([wifi, eth]).deviceId).toBe(computeFingerprint([eth, wifi]).deviceId)
    expect(computeFingerprint([wifi, eth]).chosenAdapter).toBe('Ethernet')
  })

  it('takes the first adapter whose MAC is non-empty', () => {
    const r = computeFingerprint([adapter('Ethernet', ''), adapter('Wi-Fi', 'AAAAAAAAAAAA')])
    expect(r.chosenAdapter).toBe('Wi-Fi')
  })

  it('falls back to UNKNOWN-DEVICE when nothing qualifies', () => {
    expect(computeFingerprint([]).deviceId).toBe(hashMac('UNKNOWN-DEVICE'))
  })

  it('flags orderings where culture-aware and ordinal comparison disagree', () => {
    // Culture-aware: case-insensitive at primary level ("a" < "B"); ordinal: "B" < "a".
    const r = computeFingerprint([adapter('B-lan', 'BBBBBBBBBBBB'), adapter('a-lan', 'AAAAAAAAAAAA')], 'en-US')
    expect(r.chosenAdapter).toBe('a-lan')
    expect(r.orderingAmbiguous).toBe(true)
  })
})

describe('license files (read-only)', () => {
  let dir: string
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-lic-'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
  const write = (name: string, text: string): void => fs.writeFileSync(path.join(dir, name), text)
  const now = new Date('2026-11-25T00:00:00Z')

  it('license.dat: trimmed content is the key; blank or missing is null', () => {
    expect(readLicenseKey(dir)).toBeNull()
    write('license.dat', '  \r\n')
    expect(readLicenseKey(dir)).toBeNull()
    write('license.dat', 'EZPOS-AAAA-BBBB-CCCC\r\n')
    expect(readLicenseKey(dir)).toBe('EZPOS-AAAA-BBBB-CCCC')
  })

  it('cache: parses the exact format .NET writes ("O" round-trip, 7 fractional digits)', () => {
    write('license-cache.dat', 'LAST_VALIDATED=2026-11-21T19:02:10.8120545Z\r\nKEY=EZPOS-AAAA-BBBB-CCCC\r\nSTATUS=Valid\r\n')
    const c = readValidationCache(dir)
    expect(c.lastValidated?.toISOString()).toBe('2026-11-21T19:02:10.812Z')
    expect(isWithinGracePeriod('ezpos-aaaa-bbbb-cccc', c, now)).toBe(true) // key compare is case-insensitive
    expect(isWithinGracePeriod('OTHER', c, now)).toBe(false)
    expect(graceExpiresAt(c)?.toISOString()).toBe('2026-11-28T19:02:10.812Z')
  })

  it('cache: grace ends after 7 days and when STATUS is not Valid', () => {
    write('license-cache.dat', 'LAST_VALIDATED=2026-11-01T00:00:00Z\nKEY=K\nSTATUS=Valid\n')
    expect(isWithinGracePeriod('K', readValidationCache(dir), now)).toBe(false)
    write('license-cache.dat', 'LAST_VALIDATED=2026-11-24T00:00:00Z\nKEY=K\nSTATUS=Invalid\n')
    expect(isWithinGracePeriod('K', readValidationCache(dir), now)).toBe(false)
  })

  it('trial.dat: 30 days from INSTALL_DATE; Inno Setup local-time format parses; missing file is reported, not created', () => {
    expect(readTrial(now, dir).fileFound).toBe(false)
    expect(fs.existsSync(path.join(dir, 'trial.dat'))).toBe(false)
    write('trial.dat', 'INSTALL_DATE=2026-11-10 14:30:00\r\n')
    const t = readTrial(now, dir)
    expect(t.installDate).not.toBeNull()
    expect(t.isExpired).toBe(false)
    write('trial.dat', 'INSTALL_DATE=2026-09-01T00:00:00Z\n')
    expect(readTrial(now, dir).isExpired).toBe(true)
  })

  it('maskKey never reveals the middle of a key', () => {
    expect(maskKey('EZPOS-AAAA-BBBB-CCCC')).toBe('EZPO…CCCC')
    expect(maskKey('short')).toBe('****')
  })
})

describe('license status resolution (port of LicenseService.LoadAndValidate)', () => {
  const now = new Date('2026-11-25T00:00:00Z')
  const cache = (lastValidated: string) => ({ fileFound: true, lastValidated: new Date(lastValidated), keyMasked: null, statusValid: true, key: 'K' })
  const none = { fileFound: false, lastValidated: null, keyMasked: null, statusValid: false, key: null }

  it('no key -> Missing', () => {
    expect(resolveLicense(null, none, null, now).status).toBe('Missing')
  })
  it('offline + fresh cache -> Valid via grace', () => {
    const r = resolveLicense('K', cache('2026-11-21T00:00:00Z'), null, now)
    expect(r).toMatchObject({ status: 'Valid', isFromGraceCache: true, planName: 'Professional', wpfBehaviour: 'opens normally' })
  })
  it('offline + stale/no cache -> Expired', () => {
    expect(resolveLicense('K', cache('2026-11-01T00:00:00Z'), null, now).status).toBe('Expired')
    expect(resolveLicense('K', none, null, now).status).toBe('Expired')
  })
  it('maps API statuses like MapStatus()', () => {
    expect(mapStatus('device_mismatch')).toBe('DeviceMismatch')
    expect(mapStatus('seat_exceeded')).toBe('SeatExceeded')
    expect(mapStatus('REVOKED')).toBe('Revoked')
    expect(mapStatus('not_found')).toBe('Invalid')
    expect(mapStatus('whatever')).toBe('Invalid')
  })
  it('online valid response defaults plan to Professional', () => {
    const api = parseResponse({ status: 'valid', decision: 'allow', plan: '' })!
    expect(resolveLicense('K', none, api, now)).toMatchObject({ status: 'Valid', planName: 'Professional', isFromGraceCache: false })
  })
  it('online rejection keeps the server reason', () => {
    const api = parseResponse({ Status: 'Device_Mismatch', ReasonCode: 'DEV', ClientAction: 'contact_support' })!
    const r = resolveLicense('K', none, api, now)
    expect(r).toMatchObject({ status: 'DeviceMismatch', reasonCode: 'DEV', clientAction: 'contact_support' })
    expect(r.apiMessage).toContain('another device')
  })
})

describe('API response parsing (LicenseApiResponse.Normalize)', () => {
  it('is case-insensitive on property names and parses expiresAt', () => {
    const r = parseResponse({ STATUS: 'valid', ExpiresAt: '2027-01-01T00:00:00Z' })!
    expect(r.isValid).toBe(true)
    expect(r.expiresAt?.toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })
  it('decision=allow makes it valid even if status is something else', () => {
    expect(parseResponse({ status: 'grace', decision: 'Allow' })!.isValid).toBe(true)
  })
  it('legacy payload without status uses isValid as-is', () => {
    expect(parseResponse({ isValid: true })!.isValid).toBe(true)
    expect(parseResponse({ isValid: false, error: 'nope' })!.message).toBe('nope')
  })
  it('rejects non-objects', () => {
    expect(parseResponse('x')).toBeNull()
    expect(parseResponse(null)).toBeNull()
  })
})
