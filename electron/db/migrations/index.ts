import type { Migration } from '../types'
import { baseline } from './0001_baseline'
import { salesSnapshots } from './0002_sales_snapshots'
import { categoryFk } from './0003_category_fk'

/** Append only. Order == version order. */
export const MIGRATIONS: readonly Migration[] = [baseline, salesSnapshots, categoryFk]
