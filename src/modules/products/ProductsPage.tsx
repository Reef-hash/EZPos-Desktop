import { useCallback, useMemo, useState } from 'react'
import { Button } from '@/shared/components/Button'
import { ConfirmDialog } from '@/shared/components/ConfirmDialog'
import { Input, Select } from '@/shared/components/Input'
import { PageHeader } from '@/shared/components/PageHeader'
import { StatusBadge } from '@/shared/components/StatusBadge'
import { Table, type Column } from '@/shared/components/Table'
import { useToast } from '@/shared/components/Toast'
import { useBarcodeScanner } from '@/shared/hooks/useBarcodeScanner'
import { useIpcMutation, useIpcQuery } from '@/shared/hooks/useIpcQuery'
import { unwrap } from '@/shared/lib/ipc'
import type { Product } from '@/shared/types/api'
import { CategoryModal } from './CategoryModal'
import { ProductFormModal, type FormTarget } from './ProductFormModal'
import { money, STATUS_TONE, stockStatus } from './status'

const STATUS_OPTIONS = ['All products', 'In Stock', 'Low Stock', 'Out of Stock'].map((s) => ({ value: s, label: s }))

export function ProductsPage() {
  const productsQuery = useIpcQuery(['products'], () => unwrap(window.api.products.list()))
  const categoriesQuery = useIpcQuery(['categories'], () => unwrap(window.api.categories.list()))
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const categories = categoriesQuery.data ?? []

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('All products')
  const [showCost, setShowCost] = useState(false)
  const [form, setForm] = useState<FormTarget | null>(null)
  const [managingCategories, setManagingCategories] = useState(false)
  const [deleting, setDeleting] = useState<Product | null>(null)
  const { addToast } = useToast()

  const remove = useIpcMutation((id: number) => unwrap(window.api.products.delete(id)), [['products'], ['categories']], {
    onSuccessMessage: 'Product deleted',
  })

  // Scan: show a known product, or open registration for an unknown barcode.
  useBarcodeScanner(
    (code) => {
      const found = products.find((p) => p.barcode.toLowerCase() === code.toLowerCase())
      setStatus('All products')
      if (found) {
        setSearch(found.barcode)
        addToast(`Already registered: ${found.name}`, 'info')
      } else {
        setSearch('')
        setForm({ product: null, barcode: code })
      }
    },
    !form && !managingCategories && !deleting && productsQuery.isSuccess,
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter(
      (p) => (!q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q)) && (status === 'All products' || stockStatus(p) === status),
    )
  }, [products, search, status])

  const edit = useCallback((product: Product) => setForm({ product }), [])

  const columns = useMemo<Column<Product>[]>(() => {
    const cols: Column<Product>[] = [
      {
        key: 'name',
        header: 'Product',
        accessor: (p) => (
          <>
            <p className="font-medium">{p.name}</p>
            <p className="text-xs text-neutral-500">{p.barcode}</p>
          </>
        ),
        sortable: true,
        sortValue: (p) => p.name.toLowerCase(),
      },
      { key: 'category', header: 'Category', accessor: (p) => p.category, sortable: true, sortValue: (p) => p.category.toLowerCase() },
      { key: 'price', header: 'Price', align: 'right', accessor: (p) => money(p.price), sortable: true, sortValue: (p) => p.price },
    ]
    if (showCost) {
      cols.push({ key: 'cost', header: 'Cost price', align: 'right', accessor: (p) => (p.costPrice === null ? '–' : money(p.costPrice)), sortable: true, sortValue: (p) => p.costPrice ?? -1 })
    }
    cols.push(
      { key: 'stock', header: 'Stock', align: 'right', accessor: (p) => p.stock, sortable: true, sortValue: (p) => p.stock },
      { key: 'status', header: 'Status', accessor: (p) => <StatusBadge className="whitespace-nowrap" tone={STATUS_TONE[stockStatus(p)]}>{stockStatus(p)}</StatusBadge> },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        accessor: (p) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => edit(p)}>
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(p)}>
              Delete
            </Button>
          </div>
        ),
      },
    )
    return cols
  }, [showCost, edit])

  return (
    <>
      <PageHeader
        title="Products"
        subtitle={`${visible.length} of ${products.length} products`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowCost((s) => !s)}>
              {showCost ? 'Hide cost' : 'Show cost'}
            </Button>
            <Button variant="secondary" onClick={() => setManagingCategories(true)}>
              Categories
            </Button>
            <Button onClick={() => setForm({ product: null })}>Add product</Button>
          </>
        }
      />
      <div className="mb-4 flex gap-3">
        <div className="flex-1">
          <Input aria-label="Search products" placeholder="Search by name or barcode, or scan" value={search} onChange={(e) => setSearch(e.target.value)} onFocus={(e) => e.target.select()} />
        </div>
        <div className="w-48">
          <Select aria-label="Stock status" value={status} onChange={(e) => setStatus(e.target.value)} options={STATUS_OPTIONS} />
        </div>
      </div>
      {productsQuery.isError && <p className="mb-4 text-sm text-error-700">Could not load products: {productsQuery.error.message}</p>}
      <Table
        columns={columns}
        data={visible}
        rowKey={(p) => p.id}
        isLoading={productsQuery.isLoading}
        onRowDoubleClick={edit}
        emptyState={
          products.length === 0
            ? { title: 'No products yet', description: 'Add one, or scan a barcode to register it.' }
            : { title: 'No matching products', description: 'Try another search or status.' }
        }
      />
      {form && <ProductFormModal target={form} products={products} categories={categories} onClose={() => setForm(null)} />}
      {managingCategories && <CategoryModal categories={categories} onClose={() => setManagingCategories(false)} />}
      <ConfirmDialog
        isOpen={deleting !== null}
        tone="danger"
        title="Delete product"
        confirmLabel="Delete"
        message={`Delete '${deleting?.name}'? This cannot be undone.`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(null)
        }}
      />
    </>
  )
}
