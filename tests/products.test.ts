import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS } from '../electron/db/migrations'
import { reconcileCategoryIds } from '../electron/db/migrations/0003_category_fk'
import { runMigrations } from '../electron/db/migrate'
import { addCategory, deleteCategory, listCategories, renameCategory } from '../electron/services/categoryService'
import { createProduct, deleteProduct, listProducts, nextInternalBarcode, updateProduct } from '../electron/services/productService'
import type { ProductInput } from '../src/shared/types/api'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, MIGRATIONS, ':memory:')
})

const input = (over: Partial<ProductInput> = {}): ProductInput => ({
  barcode: '111',
  name: 'Teh',
  price: 2.5,
  costPrice: null,
  stock: 10,
  category: 'General',
  reorderLevel: 5,
  unitType: 'Unit',
  conversionRate: 1,
  parentProductId: null,
  ...over,
})

const movements = (): unknown[] => db.prepare('SELECT ChangeQty q, Reason r FROM StockMovements ORDER BY Id').all()

describe('products', () => {
  it('records the opening balance and later stock edits', () => {
    const p = createProduct(db, input())
    updateProduct(db, p.id, input({ stock: 7 }))
    expect(movements()).toEqual([{ q: 10, r: 'OPENING_BALANCE' }, { q: -3, r: 'ADJUSTMENT' }])
  })

  it('rejects a barcode already in use, ignoring case', () => {
    createProduct(db, input({ barcode: 'abc' }))
    expect(() => createProduct(db, input({ barcode: 'ABC' }))).toThrow(/already used by 'Teh'/)
  })

  it('drops pack fields for non-packs and requires a Unit parent', () => {
    const unit = createProduct(db, input())
    const loose = createProduct(db, input({ barcode: '2', unitType: 'Weight', conversionRate: 6, parentProductId: unit.id }))
    expect(loose).toMatchObject({ conversionRate: 1, parentProductId: null })
    expect(() => createProduct(db, input({ barcode: '3', unitType: 'Pack', parentProductId: loose.id }))).toThrow(/sold by unit/)
  })

  it('keeps a parent product sold by unit and undeletable while packs use it', () => {
    const unit = createProduct(db, input())
    createProduct(db, input({ barcode: '2', unitType: 'Pack', conversionRate: 6, parentProductId: unit.id }))
    expect(() => updateProduct(db, unit.id, input({ unitType: 'Weight' }))).toThrow(/stay sold by unit/)
    expect(() => deleteProduct(db, unit.id)).toThrow(/Packs are linked/)
  })

  it('deletes a never-sold product with its history, but keeps a sold one', () => {
    const sold = createProduct(db, input())
    const unsold = createProduct(db, input({ barcode: '2' }))
    db.exec(`INSERT INTO Sales (DateTime, TotalAmount) VALUES ('2026-12-01 10:00:00', 2.5);
             INSERT INTO SaleItems (SaleId, ProductId, Quantity, Price) VALUES (1, ${sold.id}, 1, 2.5);`)
    expect(() => deleteProduct(db, sold.id)).toThrow(/sales history/)
    deleteProduct(db, unsold.id)
    expect(listProducts(db).map((p) => p.id)).toEqual([sold.id])
  })

  it('generates an internal barcode that is not taken', () => {
    createProduct(db, input({ barcode: 'EZP000002' }))
    expect(nextInternalBarcode(db, null)).toBe('EZP000003')
  })
})

describe('categories', () => {
  const rows = (): unknown[] =>
    db.prepare('SELECT p.Category text, c.Name fk FROM Products p LEFT JOIN Categories c ON c.Id = p.CategoryId').all()

  it('rename and delete keep the name and the id in step', () => {
    addCategory(db, 'Drinks')
    createProduct(db, input({ category: 'drinks' }))
    renameCategory(db, 'Drinks', 'Beverages')
    expect(rows()).toEqual([{ text: 'Beverages', fk: 'Beverages' }])
    deleteCategory(db, 'Beverages')
    expect(rows()).toEqual([{ text: 'General', fk: 'General' }])
  })

  it('refuses duplicates and protects General', () => {
    expect(() => addCategory(db, 'general')).toThrow(/already exists/)
    expect(() => deleteCategory(db, 'General')).toThrow(/cannot be deleted/)
    expect(() => renameCategory(db, 'General', 'Misc')).toThrow(/cannot be renamed/)
    expect(listCategories(db)).toHaveLength(7)
  })

  it('repairs a stale id left behind by a WPF category change', () => {
    createProduct(db, input())
    db.exec("UPDATE Products SET Category = 'Household'")
    expect(reconcileCategoryIds(db)).toBe(1)
    expect(rows()).toEqual([{ text: 'Household', fk: 'Household' }])
  })
})
