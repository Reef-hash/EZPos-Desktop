import { useState, type FormEvent } from 'react'
import { Button } from '@/shared/components/Button'
import { Input, Select } from '@/shared/components/Input'
import { Modal } from '@/shared/components/Modal'
import { useToast } from '@/shared/components/Toast'
import { useBarcodeScanner } from '@/shared/hooks/useBarcodeScanner'
import { useIpcMutation } from '@/shared/hooks/useIpcQuery'
import { unwrap } from '@/shared/lib/ipc'
import type { Category, Product, ProductInput, UnitType } from '@/shared/types/api'
import { ProfitPreview } from './ProfitPreview'

export type FormTarget = { product: Product } | { product: null; barcode?: string }

interface Props {
  target: FormTarget
  products: Product[]
  categories: Category[]
  onClose: () => void
}

type Errors = Partial<Record<'name' | 'barcode' | 'price' | 'cost' | 'stock' | 'reorder' | 'rate', string>>

export function ProductFormModal({ target, products, categories, onClose }: Props) {
  const editing = target.product
  const scanned = target.product === null ? target.barcode : undefined
  const { addToast } = useToast()

  // Numbers are kept as text so that half-typed values such as "2." survive.
  const [f, setF] = useState(() => ({
    name: editing?.name ?? '',
    barcode: editing?.barcode ?? scanned ?? '',
    price: editing ? editing.price.toFixed(2) : '',
    cost: editing?.costPrice != null ? editing.costPrice.toFixed(2) : '',
    stock: editing ? String(editing.stock) : '0',
    reorder: editing ? String(editing.reorderLevel) : '5',
    category: editing?.category ?? 'General',
    unitType: editing?.unitType ?? ('Unit' as UnitType),
    rate: editing ? String(editing.conversionRate) : '1',
    parentId: editing?.parentProductId != null ? String(editing.parentProductId) : '',
  }))
  const [errors, setErrors] = useState<Errors>({})
  const set = (key: keyof typeof f, value: string): void => setF((prev) => ({ ...prev, [key]: value }))

  // A scan while the form is open goes into the barcode field, wherever the cursor was.
  useBarcodeScanner((code) => {
    setF((prev) => ({ ...prev, barcode: code, name: prev.name.endsWith(code) ? prev.name.slice(0, -code.length) : prev.name }))
  })

  const save = useIpcMutation(
    (input: ProductInput) => unwrap(editing ? window.api.products.update(editing.id, input) : window.api.products.create(input)),
    [['products'], ['categories']],
    { onSuccessMessage: editing ? 'Product updated' : 'Product added' },
  )

  async function generateBarcode(): Promise<void> {
    const r = await window.api.products.nextBarcode(editing?.id ?? null)
    if (r.ok) set('barcode', r.data)
    else addToast(r.error, 'error')
  }

  function submit(e: FormEvent): void {
    e.preventDefault()
    const price = Number(f.price)
    const cost = f.cost.trim() ? Number(f.cost) : null
    const stock = Number(f.stock)
    const reorder = Number(f.reorder)
    const rate = f.unitType === 'Pack' ? Number(f.rate) : 1

    const next: Errors = {}
    if (!f.name.trim()) next.name = 'Product name is required'
    if (!f.barcode.trim()) next.barcode = 'Barcode is required'
    if (!(price > 0)) next.price = 'Enter a price above 0'
    if (cost !== null && !(cost >= 0)) next.cost = 'Enter a number, or leave empty'
    if (!f.stock.trim() || !(stock >= 0)) next.stock = 'Enter 0 or more'
    if (!Number.isInteger(reorder) || reorder < 0) next.reorder = 'Enter a whole number, 0 or more'
    if (!(rate > 0)) next.rate = 'Enter a number above 0'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    save.mutate(
      {
        name: f.name.trim(),
        barcode: f.barcode.trim(),
        price,
        // As in WPF, a cost of 0 means "not entered".
        costPrice: cost ? cost : null,
        stock,
        reorderLevel: reorder,
        category: f.category,
        unitType: f.unitType,
        conversionRate: rate,
        parentProductId: f.unitType === 'Pack' && f.parentId ? Number(f.parentId) : null,
      },
      { onSuccess: onClose },
    )
  }

  const parents = products.filter((p) => p.unitType === 'Unit' && p.id !== editing?.id)

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? 'Edit product' : scanned ? 'Register new product' : 'Add product'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" isLoading={save.isPending}>
            {editing ? 'Save changes' : scanned ? 'Register product' : 'Add product'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Product name" required value={f.name} onChange={(e) => set('name', e.target.value)} error={errors.name} autoFocus />
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <Input label="Barcode" required value={f.barcode} onChange={(e) => set('barcode', e.target.value)} error={errors.barcode} readOnly={!!scanned} />
          </div>
          {!scanned && (
            <Button variant="secondary" className="mt-6" onClick={() => void generateBarcode()}>
              Generate
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Price (RM)" required inputMode="decimal" value={f.price} onChange={(e) => set('price', e.target.value)} error={errors.price} />
          <Input label="Cost price (RM)" inputMode="decimal" value={f.cost} onChange={(e) => set('cost', e.target.value)} error={errors.cost} />
          <Input label="Stock" required inputMode="decimal" value={f.stock} onChange={(e) => set('stock', e.target.value)} error={errors.stock} />
          <Input label="Reorder level" required inputMode="numeric" value={f.reorder} onChange={(e) => set('reorder', e.target.value)} error={errors.reorder} />
          <Select label="Category" value={f.category} onChange={(e) => set('category', e.target.value)} options={categories.map((c) => ({ value: c.name, label: c.name }))} />
          <Select
            label="Sold by"
            value={f.unitType}
            onChange={(e) => set('unitType', e.target.value)}
            options={[
              { value: 'Unit', label: 'Unit' },
              { value: 'Pack', label: 'Pack' },
              { value: 'Weight', label: 'Weight (kg)' },
            ]}
          />
          {f.unitType === 'Pack' && (
            <>
              <Input label="Units per pack" required inputMode="decimal" value={f.rate} onChange={(e) => set('rate', e.target.value)} error={errors.rate} />
              <Select
                label="Parent product"
                value={f.parentId}
                onChange={(e) => set('parentId', e.target.value)}
                options={[{ value: '', label: '(None)' }, ...parents.map((p) => ({ value: String(p.id), label: p.name }))]}
              />
            </>
          )}
        </div>
        <ProfitPreview price={Number(f.price)} cost={Number(f.cost)} />
      </form>
    </Modal>
  )
}
