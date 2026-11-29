// Versioned migration runner (plan §4). Replaces the WPF app's ad-hoc TryAddColumn approach.
//
// Safety rules:
//  - Before the first migration touches an EXISTING database, take a consistent backup next to it
//    (EZPos.db.pre-electron-<timestamp>, or pre-migrate-... for later upgrades).
//  - Each migration runs in its own transaction together with its SchemaVersion row.
//  - A database newer than this build is refused, never "downgraded".
import fs from 'node:fs'
import type Database from 'better-sqlite3'
import type { Migration } from './types'

export interface MigrationResult {
  fromVersion: number
  toVersion: number
  applied: string[]
  /** Path of the pre-migration backup, or null when nothing was pending or the DB was empty. */
  backupPath: string | null
}

export class MigrationError extends Error {}

function assertSequential(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new MigrationError(`Migration list is not sequential: expected version ${i + 1} at position ${i}, got ${m.version} (${m.name}).`)
    }
  })
}

function timestamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function hasUserTables(db: Database.Database): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'SchemaVersion' LIMIT 1").get() !== undefined
}

function currentVersion(db: Database.Database): number {
  db.exec(`CREATE TABLE IF NOT EXISTS SchemaVersion (
    Version   INTEGER PRIMARY KEY,
    Name      TEXT NOT NULL,
    AppliedAt TEXT NOT NULL
  )`)
  return (db.prepare('SELECT COALESCE(MAX(Version), 0) AS v FROM SchemaVersion').get() as { v: number }).v
}

/** VACUUM INTO writes a consistent, compacted copy without needing the source to be idle. */
function backupDatabase(db: Database.Database, target: string): void {
  if (fs.existsSync(target)) throw new MigrationError(`Backup target already exists: ${target}`)
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)
}

/**
 * @param dbPath path of the open database file, used only to name the backup; pass null for in-memory DBs.
 */
export function runMigrations(db: Database.Database, migrations: readonly Migration[], dbPath: string | null, now = new Date()): MigrationResult {
  assertSequential(migrations)

  const preExistingUserData = hasUserTables(db)
  const hadSchemaVersion = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'SchemaVersion'").get() !== undefined
  const from = currentVersion(db)
  const latest = migrations.length

  if (from > latest) {
    throw new MigrationError(`Database schema version ${from} is newer than this app supports (${latest}). Update EZPos Desktop.`)
  }
  if (from === latest) return { fromVersion: from, toVersion: from, applied: [], backupPath: null }

  let backupPath: string | null = null
  if (dbPath && preExistingUserData) {
    const kind = hadSchemaVersion && from > 0 ? `pre-migrate-v${from}-to-v${latest}` : 'pre-electron'
    backupPath = `${dbPath}.${kind}-${timestamp(now)}`
    backupDatabase(db, backupPath)
  }

  const applied: string[] = []
  const insert = db.prepare('INSERT INTO SchemaVersion (Version, Name, AppliedAt) VALUES (?, ?, ?)')
  for (const m of migrations.slice(from)) {
    try {
      db.transaction(() => {
        m.up(db)
        insert.run(m.version, m.name, now.toISOString())
      })()
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      throw new MigrationError(`Migration ${m.version} (${m.name}) failed and was rolled back: ${reason}${backupPath ? ` Backup: ${backupPath}` : ''}`)
    }
    applied.push(m.name)
  }

  return { fromVersion: from, toVersion: latest, applied, backupPath }
}
