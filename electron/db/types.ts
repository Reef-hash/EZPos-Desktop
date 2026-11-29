import type Database from 'better-sqlite3'

export interface Migration {
  /** Strictly increasing, no gaps. Never renumber a migration that has shipped. */
  version: number
  name: string
  /** Runs inside a transaction; throw to roll back. Must be idempotent (client DBs are in unknown states). */
  up: (db: Database.Database) => void
}
