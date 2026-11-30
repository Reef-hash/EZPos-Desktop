// Single source of truth for navigation and routes. Phase 2 replaces each placeholder `element`
// with the real module page; nothing else (sidebar, routing) needs to change.
import type { ReactNode } from 'react'
import {
  BarcodesIcon,
  CashDrawerIcon,
  DashboardIcon,
  PrinterIcon,
  ProductsIcon,
  ReportsIcon,
  SalesIcon,
  SettingsIcon,
  StockIcon,
} from '@/shared/components/icons'
import { HardwareTestPage } from '@/modules/dev/HardwareTestPage'
import { ModulePlaceholder } from '@/app/ModulePlaceholder'

export interface ModuleDef {
  path: string
  label: string
  icon: ReactNode
  section: 'Operations' | 'Inventory' | 'Insights' | 'System'
  element: ReactNode
}

const ICON = 'size-5'

// Phase 2 order from the plan: Products -> Stock -> Sales/Payment/Receipt/Shift -> Cash Drawer -> Reports -> Barcodes -> Settings -> Dashboard.
export const MODULES: readonly ModuleDef[] = [
  { path: '/', label: 'Dashboard', icon: <DashboardIcon className={ICON} />, section: 'Operations', element: <ModulePlaceholder title="Dashboard" phase="Phase 2 (last)" features={['Revenue today, transactions, average order value', 'Low-stock count and table']} /> },
  { path: '/sales', label: 'Sales', icon: <SalesIcon className={ICON} />, section: 'Operations', element: <ModulePlaceholder title="Sales" phase="Phase 2" features={['Multiple transaction tabs, hold and switch', 'Global barcode scan capture', 'Cart, weighed products, tax modes', 'Payment (Cash, Card, QR, Cheque) and receipt printing', 'Blocked unless a shift is open']} /> },
  { path: '/cash-drawer', label: 'Cash Drawer', icon: <CashDrawerIcon className={ICON} />, section: 'Operations', element: <ModulePlaceholder title="Cash Drawer" phase="Phase 2" features={['Open and close shift, expected vs actual cash', 'Payment breakdown and shift history']} /> },
  { path: '/products', label: 'Products', icon: <ProductsIcon className={ICON} />, section: 'Inventory', element: <ModulePlaceholder title="Products" phase="Phase 2 (first)" features={['Create, edit, delete, search, scan-to-register', 'Categories, unit types, packs and conversion rates', 'Cost price and profit preview']} /> },
  { path: '/stock', label: 'Stock', icon: <StockIcon className={ICON} />, section: 'Inventory', element: <ModulePlaceholder title="Stock" phase="Phase 2" features={['Stock in, out and adjust with preview', 'Filters, summary and movement history', 'Offer label printing after stock in']} /> },
  { path: '/barcodes', label: 'Barcodes', icon: <BarcodesIcon className={ICON} />, section: 'Inventory', element: <ModulePlaceholder title="Barcodes" phase="Phase 2" features={['Selection, print queue, preview, history', 'Label template editor and PDF export', 'Quick print and scan-to-queue']} /> },
  { path: '/reports', label: 'Reports', icon: <ReportsIcon className={ICON} />, section: 'Insights', element: <ModulePlaceholder title="Reports" phase="Phase 2" features={['Period, daily and hourly summaries, top products', 'Payment breakdown, stock snapshot, low-stock', 'Export to Excel and PDF']} /> },
  { path: '/settings', label: 'Settings', icon: <SettingsIcon className={ICON} />, section: 'System', element: <ModulePlaceholder title="Settings" phase="Phase 2" features={['Store, currency, receipt footer, tax', 'Printer selection, hotkeys, backup and restore', 'Check for updates']} /> },
  { path: '/dev/hardware', label: 'Hardware test', icon: <PrinterIcon className={ICON} />, section: 'System', element: <HardwareTestPage /> },
]

export const SECTIONS = ['Operations', 'Inventory', 'Insights', 'System'] as const
