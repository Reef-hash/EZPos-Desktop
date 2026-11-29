// Plan §4: Products.CategoryId foreign key so renaming a category no longer orphans products.
// The text column `Category` stays during the transition (WPF still reads and writes it).
import { addColumnIfMissing } from '../schemaUtil'
import type { Migration } from '../types'

export const categoryFk: Migration = {
  version: 3,
  name: 'products_category_id',
  up(db) {
    addColumnIfMissing(db, 'Products', 'CategoryId', 'INTEGER NULL REFERENCES Categories(Id)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_products_category ON Products(CategoryId)')
    reconcileCategoryIds(db)
  },
}

/**
 * Fills CategoryId from the text column for products that have none, creating missing Categories rows.
 * Also called on every startup: if a client rolled back to WPF and added products there, those rows have
 * a Category name but no CategoryId, and would otherwise be invisible to category-based code.
 */
export function reconcileCategoryIds(db: import('better-sqlite3').Database): number {
  db.exec("INSERT OR IGNORE INTO Categories (Name) SELECT DISTINCT Category FROM Products WHERE CategoryId IS NULL AND Category IS NOT NULL AND Category != ''")
  return db.prepare('UPDATE Products SET CategoryId = (SELECT Id FROM Categories WHERE Name = Products.Category) WHERE CategoryId IS NULL').run().changes
}
