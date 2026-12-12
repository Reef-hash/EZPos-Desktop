// Products (port of WPF ProductService + ProductRepository).
import type Database from 'better-sqlite3'
import type { Product, ProductInput } from '../../src/shared/types/api'
import { ensureCategory } from './categoryService'

const SELECT = `SELECT Id AS id, Barcode AS barcode, Name AS name, Price AS price, CostPrice AS costPrice,
  Stock AS stock, Category AS category, ReorderLevel AS reorderLevel,
  CASE WHEN UnitType IN ('Pack', 'Weight') THEN UnitType ELSE 'Unit' END AS unitType,
  COALESCE(ConversionRate, 1) AS conversionRate, ParentProductId AS parentProductId
  FROM Products`

/** Local time in the format the WPF app writes. */
export function timestamp(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function listProducts(db: Database.Database): Product[] {
  return db.prepare(`${SELECT} ORDER BY Name COLLATE NOCASE`).all() as Product[]
}

function getProduct(db: Database.Database, id: number): Product {
  const row = db.prepare(`${SELECT} WHERE Id = ?`).get(id) as Product | undefined
  if (!row) throw new Error('That product no longer exists')
  return row
}

function barcodeOwner(db: Database.Database, barcode: string): { id: number; name: string } | undefined {
  return db.prepare('SELECT Id AS id, Name AS name FROM Products WHERE Barcode = ? COLLATE NOCASE').get(barcode) as
    | { id: number; name: string }
    | undefined
}

/** Cross-row rules. Field shapes (required, ranges) are already checked by the IPC schema. */
function prepare(db: Database.Database, input: ProductInput, id: number | null): Record<string, unknown> {
  const owner = barcodeOwner(db, input.barcode)
  if (owner && owner.id !== id) throw new Error(`Barcode already used by '${owner.name}'`)

  const isPack = input.unitType === 'Pack'
  const parentId = isPack ? input.parentProductId : null
  if (parentId !== null) {
    if (parentId === id) throw new Error('A pack cannot be its own parent')
    if (getProduct(db, parentId).unitType !== 'Unit') throw new Error('The parent product must be sold by unit')
  }

  const category = ensureCategory(db, input.category)
  return {
    ...input,
    category: category.name,
    categoryId: category.id,
    conversionRate: isPack ? input.conversionRate : 1,
    parentProductId: parentId,
    lastUpdated: timestamp(),
  }
}

function addMovement(db: Database.Database, productId: number, changeQty: number, reason: string): void {
  db.prepare('INSERT INTO StockMovements (ProductId, ChangeQty, Reason, DateTime) VALUES (?, ?, ?, ?)').run(
    productId,
    changeQty,
    reason,
    timestamp(),
  )
}

export function createProduct(db: Database.Database, input: ProductInput): Product {
  return db.transaction(() => {
    const row = prepare(db, input, null)
    const r = db
      .prepare(
        `INSERT INTO Products (Barcode, Name, Price, CostPrice, Stock, Category, CategoryId, ReorderLevel,
           MaxStock, LastUpdated, UnitType, ConversionRate, ParentProductId)
         VALUES (@barcode, @name, @price, @costPrice, @stock, @category, @categoryId, @reorderLevel,
           @maxStock, @lastUpdated, @unitType, @conversionRate, @parentProductId)`,
      )
      .run({ ...row, maxStock: Math.max(Math.trunc(input.stock * 2), 100) })
    const id = Number(r.lastInsertRowid)
    if (input.stock > 0) addMovement(db, id, input.stock, 'OPENING_BALANCE')
    return getProduct(db, id)
  })()
}

export function updateProduct(db: Database.Database, id: number, input: ProductInput): Product {
  return db.transaction(() => {
    const before = getProduct(db, id)
    if (before.unitType === 'Unit' && input.unitType !== 'Unit' && hasPacks(db, id)) {
      throw new Error('Packs are linked to this product, so it must stay sold by unit')
    }
    db.prepare(
      `UPDATE Products SET Barcode = @barcode, Name = @name, Price = @price, CostPrice = @costPrice,
         Stock = @stock, Category = @category, CategoryId = @categoryId, ReorderLevel = @reorderLevel,
         LastUpdated = @lastUpdated, UnitType = @unitType, ConversionRate = @conversionRate,
         ParentProductId = @parentProductId
       WHERE Id = @id`,
    ).run({ ...prepare(db, input, id), id })
    // WPF changed stock here without a trace; record it so the stock history adds up.
    if (input.stock !== before.stock) addMovement(db, id, input.stock - before.stock, 'ADJUSTMENT')
    return getProduct(db, id)
  })()
}

function hasPacks(db: Database.Database, id: number): boolean {
  return db.prepare("SELECT 1 FROM Products WHERE ParentProductId = ? AND UnitType = 'Pack'").get(id) !== undefined
}

/**
 * Refuses products that have been sold (their sale lines would lose their product) or that packs depend on.
 * Stock history and label history of a never-sold product go with it.
 */
export function deleteProduct(db: Database.Database, id: number): void {
  db.transaction(() => {
    const product = getProduct(db, id)
    if (db.prepare('SELECT 1 FROM SaleItems WHERE ProductId = ?').get(id)) {
      throw new Error(`'${product.name}' has sales history and cannot be deleted`)
    }
    if (hasPacks(db, id)) throw new Error(`Packs are linked to '${product.name}'. Delete or relink them first`)
    db.prepare('DELETE FROM StockMovements WHERE ProductId = ?').run(id)
    db.prepare('DELETE FROM BarcodeLabels WHERE ProductId = ?').run(id)
    db.prepare('DELETE FROM Products WHERE Id = ?').run(id)
  })()
}

/** EZP + 6-digit id, as WPF does, skipping any code already taken. */
export function nextInternalBarcode(db: Database.Database, id: number | null): string {
  let n = id ?? (db.prepare('SELECT COALESCE(MAX(Id), 0) + 1 AS n FROM Products').get() as { n: number }).n
  for (;;) {
    const code = `EZP${String(n).padStart(6, '0')}`
    const owner = barcodeOwner(db, code)
    if (!owner || owner.id === id) return code
    n++
  }
}
