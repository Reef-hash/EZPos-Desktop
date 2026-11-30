// Typed contract between the Electron main process and the renderer (window.api).
// Types only — this file must not import anything from electron/ so the renderer bundle stays clean.

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface PrinterSummary {
  name: string
  displayName: string
  description: string
  isDefault: boolean
}

export interface PrintOutcome {
  /** Human-readable summary of what was handed to the spooler. */
  detail: string
}

export interface SaleRow {
  id: number
  dateTime: string
  totalAmount: number
  paymentMethod: string | null
}

export interface DbSnapshot {
  sourcePath: string
  copyPath: string
  sizeBytes: number
  tables: string[]
  productCount: number
  saleCount: number
  lastSales: SaleRow[]
}

export interface NetAdapterInfo {
  name: string
  mac: string
  ifType: number
  operStatus: number
}

export interface FingerprintInfo {
  deviceId: string
  chosenAdapter: string | null
  orderingAmbiguous: boolean
  candidates: NetAdapterInfo[]
}

export interface LicenseInfoView {
  status: string
  planName: string
  expiryDate: string | null
  reasonCode: string
  clientAction: string
  apiMessage: string
  isFromGraceCache: boolean
  wpfBehaviour: string
}

export interface LicenseReportView {
  dataDir: string
  deviceId: string
  keyPresent: boolean
  keyMasked: string | null
  cache: { found: boolean; lastValidated: string | null; keyMatches: boolean | null; graceExpiresAt: string | null; withinGrace: boolean }
  trial: { fileFound: boolean; installDate: string | null; expiryDate: string | null; isExpired: boolean | null; note: string }
  apiUrl: string
  offlineStatus: LicenseInfoView
  online: { status: LicenseInfoView; httpOutcome: 'valid' | 'rejected' | 'offline'; rawStatus: string; serverMessage: string; wokeBackend: boolean } | null
  machine: string
}

export interface AppStatus {
  version: string
  schemaVersion: number
  dbPath: string
  /** Migrations applied on this start (empty when up to date). */
  migrationsApplied: string[]
  /** Pre-migration backup taken on this start, if any. */
  backupPath: string | null
}

export interface EzPosApi {
  app: {
    status: () => Promise<Result<AppStatus>>
  }
  printers: {
    list: () => Promise<Result<PrinterSummary[]>>
  }
  print: {
    sampleReceipt: (printerName: string) => Promise<Result<PrintOutcome>>
    kickDrawer: (printerName: string) => Promise<Result<PrintOutcome>>
    /** Strategy 1: HTML through the driver, silent. */
    labelHtml: (printerName: string) => Promise<Result<PrintOutcome>>
    /** Strategy 2: raw TSPL through winspool. */
    labelTspl: (printerName: string) => Promise<Result<PrintOutcome>>
  }
  db: {
    snapshot: () => Promise<Result<DbSnapshot>>
  }
  device: {
    fingerprint: () => Promise<Result<FingerprintInfo>>
  }
  license: {
    report: () => Promise<Result<LicenseReportView>>
    /** Read-only validate call. Never activates, never writes license files. */
    revalidate: () => Promise<Result<LicenseReportView>>
  }
}

declare global {
  interface Window {
    api: EzPosApi
  }
}
