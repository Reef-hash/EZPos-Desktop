import type Database from 'better-sqlite3'
import { z } from 'zod'
import { addCategory, deleteCategory, listCategories, renameCategory } from '../services/categoryService'
import { createProduct, deleteProduct, listProducts, nextInternalBarcode, updateProduct } from '../services/productService'
import { handle, handleNoArg } from './handle'

const id = z.number().int().positive()
const categoryName = z.string().trim().min(1, 'Enter a category name').max(100)

const productInput = z.object({
  barcode: z.string().trim().min(1, 'Barcode is required'),
  name: z.string().trim().min(1, 'Product name is required'),
  price: z.number().positive('Price must be more than 0'),
  costPrice: z.number().positive().nullable(),
  stock: z.number().min(0, 'Stock cannot be negative'),
  category: z.string().trim().max(100),
  reorderLevel: z.number().int().min(0, 'Reorder level must be a whole number, 0 or more'),
  unitType: z.enum(['Unit', 'Pack', 'Weight']),
  conversionRate: z.number().positive('Units per pack must be more than 0'),
  parentProductId: id.nullable(),
})

export function registerProductHandlers(db: Database.Database): void {
  handleNoArg('products:list', () => listProducts(db))
  handle('products:create', productInput, (input) => createProduct(db, input))
  handle('products:update', z.object({ id, input: productInput }), (a) => updateProduct(db, a.id, a.input))
  handle('products:delete', id, (productId) => {
    deleteProduct(db, productId)
    return null
  })
  handle('products:nextBarcode', id.nullable(), (productId) => nextInternalBarcode(db, productId))

  handleNoArg('categories:list', () => listCategories(db))
  handle('categories:add', categoryName, (name) => {
    addCategory(db, name)
    return null
  })
  handle('categories:rename', z.object({ oldName: categoryName, newName: categoryName }), (a) => {
    renameCategory(db, a.oldName, a.newName)
    return null
  })
  handle('categories:delete', categoryName, (name) => {
    deleteCategory(db, name)
    return null
  })
}
