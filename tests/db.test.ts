import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS } from '../electron/db/migrations'
import { reconcileCategoryIds } from '../electron/db/migrations/0003_category_fk'
import { MigrationError, runMigrations } from '../electron/db/migrate'
import { columnExists } from '../electron/db/schemaUtil'
import type { Migration } from '../electron/db/types'

let dir: string
let dbPath: string
const open = (): Database.Database => {
  const db = new Database(dbPath)
  db.pragma('foreign_keys = ON')
  return db
}
const backups = (): string[] => fs.readdirSync(dir).filter((f) => f.includes('.pre-'))

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-mig-'))
  dbPath = path.join(dir, 'EZPos.db')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

/** The OLDEST WPF shape: no Category/ReorderLevel/... columns on Products, no PaymentMethod on Sales. */
function createOldestWpfDb(): void {
  const db = new Database(dbPath)
  db.exec(`
    CREATE TABLE Products (Id INTEGER PRIMARY KEY AUTOINCREMENT, Barcode TEXT UNIQUE NOT NULL, Name TEXT NOT NULL, Price REAL NOT NULL, Stock REAL NOT NULL);
    CREATE TABLE Sales (Id INTEGER PRIMARY KEY AUTOINCREMENT, DateTime TEXT NOT NULL, TotalAmount REAL NOT NULL);
    CREATE TABLE SaleItems (Id INTEGER PRIMARY KEY AUTOINCREMENT, SaleId INTEGER NOT NULL, ProductId INTEGER NOT NULL, Quantity REAL NOT NULL, Price REAL NOT NULL);
    INSERT INTO Products (Barcode, Name, Price, Stock) VALUES ('111', 'Teh', 2.5, 10), ('222', 'Kopi', 3, 5);
    INSERT INTO Sales (DateTime, TotalAmount) VALUES ('2026-11-01 10:00:00', 5.5);
    INSERT INTO SaleItems (SaleId, ProductId, Quantity, Price) VALUES (1, 1, 1, 2.5), (1, 2, 1, 3);
  `)
  db.close()
}

describe('migrations on an empty database', () => {
  it('creates the full schema, records every version, and takes no backup', () => {
    const db = open()
    const r = runMigrations(db, MIGRATIONS, dbPath)
    expect(r).toMatchObject({ fromVersion: 0, toVersion: 3, backupPath: null })
    expect(r.applied).toHaveLength(3)
    expect((db.prepare('SELECT COUNT(*) n FROM Categories').get() as { n: number }).n).toBe(7)
    for (const [t, c] of [['Sales', 'Subtotal'], ['Sales', 'ShiftId'], ['SaleItems', 'CostPrice'], ['SaleItems', 'ProductName'], ['Products', 'CategoryId']] as const) {
      expect(columnExists(db, t, c), `${t}.${c}`).toBe(true)
    }
    db.close()
    expect(backups()).toEqual([])
  })

  it('is a no-op the second time', () => {
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    const again = runMigrations(db, MIGRATIONS, dbPath)
    expect(again).toMatchObject({ applied: [], backupPath: null, fromVersion: 3, toVersion: 3 })
    db.close()
  })
})

describe('migrations on an existing WPF database', () => {
  it('backs up first as EZPos.db.pre-electron-<timestamp>, and the backup is the untouched old schema', () => {
    createOldestWpfDb()
    const db = open()
    const r = runMigrations(db, MIGRATIONS, dbPath, new Date(2026, 10, 30, 9, 5, 7))
    expect(r.backupPath).toBe(`${dbPath}.pre-electron-20261130-090507`)
    db.close()

    const backup = new Database(r.backupPath!, { readonly: true })
    expect(columnExists(backup, 'Sales', 'Subtotal')).toBe(false)
    expect(columnExists(backup, 'Products', 'CategoryId')).toBe(false)
    expect((backup.prepare('SELECT COUNT(*) n FROM Products').get() as { n: number }).n).toBe(2)
    backup.close()
  })

  it('preserves all rows, defaults new product columns, and leaves new sales columns NULL for old rows', () => {
    createOldestWpfDb()
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    expect(db.prepare('SELECT Name, Category, ReorderLevel, CategoryId IS NOT NULL AS hasCat FROM Products ORDER BY Id').all()).toEqual([
      { Name: 'Teh', Category: 'General', ReorderLevel: 5, hasCat: 1 },
      { Name: 'Kopi', Category: 'General', ReorderLevel: 5, hasCat: 1 },
    ])
    expect(db.prepare('SELECT Subtotal, TaxAmount, ShiftId, PaymentMethod FROM Sales').get()).toEqual({ Subtotal: null, TaxAmount: null, ShiftId: null, PaymentMethod: 'Cash' })
    expect(db.prepare('SELECT CostPrice, ProductName FROM SaleItems').all()).toEqual([
      { CostPrice: null, ProductName: null },
      { CostPrice: null, ProductName: null },
    ])
    db.close()
  })

  it('keeps the WPF rollback path working: WPF-style inserts (no new columns) still succeed', () => {
    createOldestWpfDb()
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    expect(() => {
      db.prepare("INSERT INTO Sales (DateTime, TotalAmount, PaymentMethod) VALUES ('2026-11-02 09:00:00', 9, 'Card')").run()
      db.prepare('INSERT INTO SaleItems (SaleId, ProductId, Quantity, Price) VALUES (2, 1, 2, 4.5)').run()
      db.prepare("INSERT INTO Products (Barcode, Name, Price, Stock, Category) VALUES ('333', 'Roti', 1, 1, 'Bakery')").run()
    }).not.toThrow()
    db.close()
  })

  it('maps existing category names to CategoryId and creates missing categories', () => {
    const old = new Database(dbPath)
    old.exec(`
      CREATE TABLE Products (Id INTEGER PRIMARY KEY AUTOINCREMENT, Barcode TEXT UNIQUE NOT NULL, Name TEXT NOT NULL, Price REAL NOT NULL, Stock REAL NOT NULL, Category TEXT NOT NULL DEFAULT 'General');
      INSERT INTO Products (Barcode, Name, Price, Stock, Category) VALUES ('1', 'A', 1, 1, 'Electronics'), ('2', 'B', 1, 1, 'Custom Cat');
    `)
    old.close()
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    const rows = db.prepare('SELECT p.Name, c.Name AS cat FROM Products p JOIN Categories c ON c.Id = p.CategoryId ORDER BY p.Id').all()
    expect(rows).toEqual([{ Name: 'A', cat: 'Electronics' }, { Name: 'B', cat: 'Custom Cat' }])
    db.close()
  })

  it('reconcileCategoryIds repairs products added by WPF after a rollback', () => {
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    db.prepare("INSERT INTO Products (Barcode, Name, Price, Stock, Category) VALUES ('9', 'Z', 1, 1, 'Frozen')").run()
    expect(reconcileCategoryIds(db)).toBe(1)
    expect(db.prepare("SELECT c.Name FROM Products p JOIN Categories c ON c.Id = p.CategoryId WHERE p.Barcode = '9'").get()).toEqual({ Name: 'Frozen' })
    expect(reconcileCategoryIds(db)).toBe(0)
    db.close()
  })

  it('later upgrades get a pre-migrate-vX-to-vY backup', () => {
    const db = open()
    runMigrations(db, MIGRATIONS.slice(0, 2), dbPath)
    const r = runMigrations(db, MIGRATIONS, dbPath, new Date(2026, 0, 2, 3, 4, 5))
    expect(r.backupPath).toBe(`${dbPath}.pre-migrate-v2-to-v3-20260102-030405`)
    db.close()
  })
})

describe('failure handling', () => {
  it('rolls a failing migration back completely, keeps earlier ones, and reports the backup', () => {
    createOldestWpfDb()
    const boom: Migration = {
      version: 4,
      name: 'boom',
      up(db) {
        db.exec('CREATE TABLE Half (Id INTEGER)')
        throw new Error('kaboom')
      },
    }
    const db = open()
    expect(() => runMigrations(db, [...MIGRATIONS, boom], dbPath)).toThrow(/Migration 4 \(boom\) failed and was rolled back: kaboom.*Backup:/)
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'Half'").get()).toBeUndefined()
    expect((db.prepare('SELECT MAX(Version) v FROM SchemaVersion').get() as { v: number }).v).toBe(3)
    db.close()
  })

  it('refuses a database newer than the app', () => {
    const db = open()
    runMigrations(db, MIGRATIONS, dbPath)
    db.prepare("INSERT INTO SchemaVersion VALUES (99, 'future', 'x')").run()
    expect(() => runMigrations(db, MIGRATIONS, dbPath)).toThrow(MigrationError)
    db.close()
  })

  it('rejects a non-sequential migration list', () => {
    const db = open()
    expect(() => runMigrations(db, [MIGRATIONS[0]!, MIGRATIONS[2]!], dbPath)).toThrow(/not sequential/)
    db.close()
  })
})
