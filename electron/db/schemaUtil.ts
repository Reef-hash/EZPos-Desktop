// Small schema helpers for migrations. SQLite has no "ADD COLUMN IF NOT EXISTS", and client databases
// created by the WPF app can be at any historical stage, so migrations must be idempotent.
import type Database from 'better-sqlite3'

// Identifiers are interpolated into DDL (SQLite cannot bind them), so only accept plain names.
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

function assertIdentifier(name: string): void {
  if (!IDENTIFIER.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`)
}

export function tableExists(db: Database.Database, table: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined
}

export function columnExists(db: Database.Database, table: string, column: string): boolean {
  assertIdentifier(table)
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name.toLowerCase() === column.toLowerCase())
}

/** Returns true when the column was added, false when it was already there. */
export function addColumnIfMissing(db: Database.Database, table: string, column: string, definition: string): boolean {
  assertIdentifier(table)
  assertIdentifier(column)
  if (columnExists(db, table, column)) return false
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  return true
}
