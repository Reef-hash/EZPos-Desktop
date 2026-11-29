// Baseline: brings ANY existing WPF-created database (or an empty file) to the schema the WPF app
// has after Database.Initialize() in v1.7.x. Port of src/DataAccess/Repositories/Database.cs.
// Idempotent by construction: CREATE IF NOT EXISTS plus add-column-if-missing.
import { addColumnIfMissing } from '../schemaUtil'
import type { Migration } from '../types'

const DEFAULT_CATEGORIES = ['General', 'Food & Beverage', 'Electronics', 'Household', 'Clothing', 'Health & Beauty', 'Other']

export const baseline: Migration = {
  version: 1,
  name: 'baseline_wpf_schema',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS Products (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        Barcode TEXT UNIQUE NOT NULL,
        Name TEXT NOT NULL,
        Price REAL NOT NULL,
        Stock REAL NOT NULL,
        Category TEXT NOT NULL DEFAULT 'General',
        ReorderLevel INTEGER NOT NULL DEFAULT 5,
        MaxStock INTEGER NOT NULL DEFAULT 100,
        LastUpdated TEXT NOT NULL DEFAULT '',
        UnitType TEXT NOT NULL DEFAULT 'Unit',
        ConversionRate REAL NOT NULL DEFAULT 1,
        ParentProductId INTEGER NULL
      );
      CREATE TABLE IF NOT EXISTS Sales (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        DateTime TEXT NOT NULL,
        TotalAmount REAL NOT NULL,
        PaymentMethod TEXT NOT NULL DEFAULT 'Cash'
      );
      CREATE TABLE IF NOT EXISTS SaleItems (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        SaleId INTEGER NOT NULL,
        ProductId INTEGER NOT NULL,
        Quantity REAL NOT NULL,
        Price REAL NOT NULL,
        FOREIGN KEY(SaleId) REFERENCES Sales(Id),
        FOREIGN KEY(ProductId) REFERENCES Products(Id)
      );
      CREATE TABLE IF NOT EXISTS StockMovements (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        ProductId INTEGER NOT NULL,
        ChangeQty REAL NOT NULL,
        Reason TEXT NOT NULL,
        DateTime TEXT NOT NULL,
        FOREIGN KEY(ProductId) REFERENCES Products(Id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode ON Products(Barcode);
      CREATE TABLE IF NOT EXISTS Categories (
        Id   INTEGER PRIMARY KEY AUTOINCREMENT,
        Name TEXT    NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS CashSessions (
        Id                INTEGER PRIMARY KEY AUTOINCREMENT,
        OpenedAt          TEXT    NOT NULL,
        ClosedAt          TEXT    NULL,
        OpenedByUser      TEXT    NOT NULL DEFAULT 'Cashier',
        ClosedByUser      TEXT    NULL,
        OpeningBalance    REAL    NOT NULL DEFAULT 0,
        ExpectedCash      REAL    NOT NULL DEFAULT 0,
        ActualCash        REAL    NULL,
        DiscrepancyAmount REAL    NULL,
        Status            TEXT    NOT NULL DEFAULT 'Open',
        Notes             TEXT    NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cashsessions_status ON CashSessions(Status);
      CREATE TABLE IF NOT EXISTS BarcodeLabels (
        Id            INTEGER PRIMARY KEY AUTOINCREMENT,
        ProductId     INTEGER NOT NULL,
        PrintedAt     TEXT    NOT NULL,
        Quantity      INTEGER NOT NULL DEFAULT 1,
        TemplateName  TEXT    NOT NULL DEFAULT 'Standard',
        BarcodeFormat TEXT    NOT NULL DEFAULT 'Code128',
        FOREIGN KEY(ProductId) REFERENCES Products(Id)
      );
      CREATE INDEX IF NOT EXISTS idx_barcodelabels_product ON BarcodeLabels(ProductId);
      CREATE INDEX IF NOT EXISTS idx_barcodelabels_date    ON BarcodeLabels(PrintedAt);
    `)

    // Columns the WPF app added over time (MigrateProductsTable / MigrateSalesTable).
    addColumnIfMissing(db, 'Products', 'Category', "TEXT NOT NULL DEFAULT 'General'")
    addColumnIfMissing(db, 'Products', 'ReorderLevel', 'INTEGER NOT NULL DEFAULT 5')
    addColumnIfMissing(db, 'Products', 'MaxStock', 'INTEGER NOT NULL DEFAULT 100')
    addColumnIfMissing(db, 'Products', 'LastUpdated', "TEXT NOT NULL DEFAULT ''")
    addColumnIfMissing(db, 'Products', 'UnitType', "TEXT NOT NULL DEFAULT 'Unit'")
    addColumnIfMissing(db, 'Products', 'ConversionRate', 'REAL NOT NULL DEFAULT 1')
    addColumnIfMissing(db, 'Products', 'ParentProductId', 'INTEGER NULL')
    addColumnIfMissing(db, 'Products', 'CostPrice', 'REAL NULL DEFAULT NULL')
    addColumnIfMissing(db, 'Products', 'BarcodeFormat', "TEXT NOT NULL DEFAULT 'Code128'")
    addColumnIfMissing(db, 'Sales', 'PaymentMethod', "TEXT NOT NULL DEFAULT 'Cash'")

    // Same seeding as WPF SeedCategories: defaults, then any category already used by a product.
    const insert = db.prepare('INSERT OR IGNORE INTO Categories (Name) VALUES (?)')
    for (const name of DEFAULT_CATEGORIES) insert.run(name)
    db.exec("INSERT OR IGNORE INTO Categories (Name) SELECT DISTINCT Category FROM Products WHERE Category IS NOT NULL AND Category != ''")
  },
}
