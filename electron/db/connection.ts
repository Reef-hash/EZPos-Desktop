// SQLite connection for the live EZPos database (%ProgramData%\EZPos\EZPos.db).
//
// Deliberately NOT switching to WAL: the WPF app uses the default rollback journal, and clients may roll
// back to it or copy the single EZPos.db file as a backup. WAL would put recent writes in a sidecar file.
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from '../licensing/files'
import { reconcileCategoryIds } from './migrations/0003_category_fk'
import { MIGRATIONS } from './migrations'
import { runMigrations, type MigrationResult } from './migrate'

let db: Database.Database | null = null

/**
 * Production: %ProgramData%\EZPos\EZPos.db (shared with the WPF app).
 * Dev (vite dev server): ./data/EZPos.dev.db, so "npm run dev" never migrates a real client database.
 * EZPOS_DB_PATH overrides both (e.g. to point dev at a COPY of a client DB).
 */
export function resolveDbPath(): string {
  if (process.env.EZPOS_DB_PATH) return process.env.EZPOS_DB_PATH
  if (process.env.VITE_DEV_SERVER_URL) return path.resolve(process.cwd(), 'data', 'EZPos.dev.db')
  return path.join(dataDir(), 'EZPos.db')
}

export function openDatabase(dbPath: string): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const conn = new Database(dbPath)
  conn.pragma('foreign_keys = ON')
  // The WPF app may still be open on the same file during a pilot; wait instead of failing instantly.
  conn.pragma('busy_timeout = 5000')
  return conn
}

export interface DbInit {
  db: Database.Database
  path: string
  migration: MigrationResult
  /** Products whose CategoryId was filled in on this start (non-zero after a WPF rollback). */
  categoriesReconciled: number
}

/** Opens the live database, migrates it, and keeps the singleton. Throws on migration failure. */
export function initDatabase(dbPath = resolveDbPath()): DbInit {
  if (db) throw new Error('Database already initialised')
  const conn = openDatabase(dbPath)
  try {
    const migration = runMigrations(conn, MIGRATIONS, dbPath)
    const categoriesReconciled = conn.transaction(() => reconcileCategoryIds(conn))()
    db = conn
    return { db: conn, path: dbPath, migration, categoriesReconciled }
  } catch (err) {
    conn.close()
    throw err
  }
}

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialised')
  return db
}

export function closeDb(): void {
  db?.close()
  db = null
}
