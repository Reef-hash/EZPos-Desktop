// Plan §4: store what a receipt needs so it can be reprinted exactly, tie sales to a shift, and
// snapshot product name/cost on each line so profit reports survive later edits.
//
// Additive only, every column nullable: the WPF app (rollback path) inserts into these tables without
// knowing the new columns, and old rows stay NULL. Reports must treat NULL as "unknown".
import { addColumnIfMissing } from '../schemaUtil'
import type { Migration } from '../types'

export const salesSnapshots: Migration = {
  version: 2,
  name: 'sales_and_items_snapshots',
  up(db) {
    addColumnIfMissing(db, 'Sales', 'Subtotal', 'REAL NULL')
    addColumnIfMissing(db, 'Sales', 'TaxAmount', 'REAL NULL')
    addColumnIfMissing(db, 'Sales', 'DiscountAmount', 'REAL NULL')
    addColumnIfMissing(db, 'Sales', 'AmountPaid', 'REAL NULL')
    addColumnIfMissing(db, 'Sales', 'ChangeGiven', 'REAL NULL')
    addColumnIfMissing(db, 'Sales', 'ShiftId', 'INTEGER NULL REFERENCES CashSessions(Id)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_sales_shift ON Sales(ShiftId)')

    addColumnIfMissing(db, 'SaleItems', 'CostPrice', 'REAL NULL')
    addColumnIfMissing(db, 'SaleItems', 'ProductName', 'TEXT NULL')
  },
}
