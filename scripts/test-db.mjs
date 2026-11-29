// Exercises electron/db/spikeDb.ts against synthetic copies of the WPF schema (the machine's real DBs
// have no sales). better-sqlite3 is built for Electron's ABI, so run through Electron-as-Node:
//   npm run spike:db
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

if (!process.versions.electron) {
  const electron = createRequire(import.meta.url)('electron')
  const r = spawnSync(electron, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  process.exit(r.status ?? 1)
}

const { build } = await import('vite')
const fs = await import('node:fs')
const os = await import('node:os')
const assert = (await import('node:assert/strict')).default

const outDir = path.join(root, 'node_modules', '.tmp', 'db-spike')
await build({
  root,
  logLevel: 'error',
  configFile: false,
  build: { ssr: path.join(root, 'electron/db/spikeDb.ts'), outDir, emptyOutDir: true, rollupOptions: { output: { format: 'esm', entryFileNames: 'spikeDb.mjs' } } },
  ssr: { external: ['better-sqlite3', 'koffi'] },
})
const { readDbSnapshot } = await import(`file:///${path.join(outDir, 'spikeDb.mjs').replace(/\\/g, '/')}`)
const Database = createRequire(import.meta.url)('better-sqlite3')

// Schema verbatim from EZPos-System/src/DataAccess/Repositories/Database.cs (Sales without PaymentMethod = pre-migration client).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ezpos-dbtest-'))
const make = (file, withPayment) => {
  const db = new Database(file)
  db.exec(`
    CREATE TABLE Products (Id INTEGER PRIMARY KEY AUTOINCREMENT, Barcode TEXT UNIQUE NOT NULL, Name TEXT NOT NULL, Price REAL NOT NULL, Stock REAL NOT NULL, Category TEXT NOT NULL DEFAULT 'General', ReorderLevel INTEGER NOT NULL DEFAULT 5, MaxStock INTEGER NOT NULL DEFAULT 100, LastUpdated TEXT NOT NULL DEFAULT '', UnitType TEXT NOT NULL DEFAULT 'Unit', ConversionRate REAL NOT NULL DEFAULT 1, ParentProductId INTEGER NULL);
    CREATE TABLE Sales (Id INTEGER PRIMARY KEY AUTOINCREMENT, DateTime TEXT NOT NULL, TotalAmount REAL NOT NULL${withPayment ? ", PaymentMethod TEXT NOT NULL DEFAULT 'Cash'" : ''});
  `)
  for (let i = 1; i <= 3; i++) db.prepare('INSERT INTO Products (Barcode, Name, Price, Stock) VALUES (?,?,?,?)').run(`B${i}`, `P${i}`, 1, 1)
  for (let i = 1; i <= 8; i++) {
    if (withPayment) db.prepare('INSERT INTO Sales (DateTime, TotalAmount, PaymentMethod) VALUES (?,?,?)').run(`2026-11-0${i} 10:00:00`, i * 1.5, i % 2 ? 'Cash' : 'Card')
    else db.prepare('INSERT INTO Sales (DateTime, TotalAmount) VALUES (?,?)').run(`2026-11-0${i} 10:00:00`, i * 1.5)
  }
  db.close()
}

const modern = path.join(tmp, 'modern.db')
const legacy = path.join(tmp, 'legacy.db')
make(modern, true)
make(legacy, false)

const a = readDbSnapshot(modern)
assert.equal(a.productCount, 3)
assert.equal(a.saleCount, 8)
assert.deepEqual(a.lastSales.map((s) => s.id), [8, 7, 6, 5, 4])
assert.equal(a.lastSales[0].paymentMethod, 'Card')
assert.notEqual(a.copyPath, modern) // never opens the original

const b = readDbSnapshot(legacy)
assert.equal(b.lastSales[0].paymentMethod, null) // tolerates a Sales table without PaymentMethod

// The original must be untouched: still openable read-write and unchanged in size.
const before = fs.statSync(modern).size
readDbSnapshot(modern)
assert.equal(fs.statSync(modern).size, before)

console.log('DB spike tests passed (modern + legacy schema, last-5 ordering, original untouched)')
fs.rmSync(tmp, { recursive: true, force: true })
