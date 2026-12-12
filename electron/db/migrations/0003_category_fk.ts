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
 * Makes CategoryId agree with the text column, creating missing Categories rows. The text column wins
 * because WPF only writes that one. Also called on every startup: after a rollback to WPF, products added
 * there have no CategoryId and products re-categorised there have a stale one.
 */
export function reconcileCategoryIds(db: import('better-sqlite3').Database): number {
  db.exec("INSERT OR IGNORE INTO Categories (Name) SELECT DISTINCT Category FROM Products WHERE Category IS NOT NULL AND Category != ''")
  return db
    .prepare(
      `UPDATE Products SET CategoryId = (SELECT Id FROM Categories WHERE Name = Products.Category)
       WHERE Category IS NOT NULL AND Category != ''
         AND CategoryId IS NOT (SELECT Id FROM Categories WHERE Name = Products.Category)`,
    )
    .run().changes
}
