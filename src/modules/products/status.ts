import type { BadgeTone } from '@/shared/components/StatusBadge'
import type { Product } from '@/shared/types/api'

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock'

export function stockStatus(p: Pick<Product, 'stock' | 'reorderLevel'>): StockStatus {
  if (p.stock <= 0) return 'Out of Stock'
  return p.stock <= p.reorderLevel ? 'Low Stock' : 'In Stock'
}

export const STATUS_TONE: Record<StockStatus, BadgeTone> = { 'In Stock': 'success', 'Low Stock': 'warning', 'Out of Stock': 'error' }

export const money = (n: number): string => `RM\u00a0${n.toFixed(2)}`
