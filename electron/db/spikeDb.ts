// Phase 0: open a COPY of the live EZPos.db read-only. Never touches the original beyond copying it.
// Real migrations / schema versioning arrive in Phase 1 (see docs/planning/electron-rewrite.md §4).
import Database from 'better-sqlite3'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dataDir } from '../licensing/files'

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

/** Copies EZPos.db (and its -wal/-shm sidecars if present) so a live WPF session is never disturbed. */
function copyDb(source: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-spike-'))
  const target = path.join(dir, 'EZPos.copy.db')
  fs.copyFileSync(source, target)
  for (const ext of ['-wal', '-shm']) {
    if (fs.existsSync(source + ext)) fs.copyFileSync(source + ext, target + ext)
  }
  return target
}

export function readDbSnapshot(sourcePath = path.join(dataDir(), 'EZPos.db')): DbSnapshot {
  if (!fs.existsSync(sourcePath)) throw new Error(`EZPos.db not found at ${sourcePath}`)
  const copyPath = copyDb(sourcePath)

  const db = new Database(copyPath, { readonly: true, fileMustExist: true })
  try {
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name)

    // Sales.PaymentMethod was added later by the WPF app via ALTER TABLE; tolerate databases without it.
    const saleCols = (db.prepare('PRAGMA table_info(Sales)').all() as { name: string }[]).map((c) => c.name)
    const paymentExpr = saleCols.includes('PaymentMethod') ? 'PaymentMethod' : 'NULL'

    const productCount = (db.prepare('SELECT COUNT(*) AS n FROM Products').get() as { n: number }).n
    const saleCount = (db.prepare('SELECT COUNT(*) AS n FROM Sales').get() as { n: number }).n
    const lastSales = (
      db.prepare(`SELECT Id AS id, DateTime AS dateTime, TotalAmount AS totalAmount, ${paymentExpr} AS paymentMethod FROM Sales ORDER BY Id DESC LIMIT 5`).all() as SaleRow[]
    )

    return { sourcePath, copyPath, sizeBytes: fs.statSync(sourcePath).size, tables, productCount, saleCount, lastSales }
  } finally {
    db.close()
  }
}
