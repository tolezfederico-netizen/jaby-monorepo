import { isLowStock, isSoldOut, type ProductType } from '@jaby/shared'
import { NO_BRAND } from './brands'

export const MAX_FEATURED_PRODUCTS = 6

export type ProductFilter =
  | 'all'
  | 'active'
  | 'paused'
  | 'out_of_stock'
  | 'low_stock'
  | 'no_image'
  | 'deleted'

export const PRODUCT_FILTERS: { key: ProductFilter; label: string; onlyIfAny?: boolean }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'active', label: 'En la tienda' },
  { key: 'paused', label: 'Pausados' },
  { key: 'out_of_stock', label: 'No hay' },
  { key: 'low_stock', label: 'Queda poco', onlyIfAny: true },
  { key: 'no_image', label: 'Sin foto', onlyIfAny: true },
  { key: 'deleted', label: 'Eliminados', onlyIfAny: true },
]

export const getProductFilter = (value: string | null): ProductFilter =>
  PRODUCT_FILTERS.find(({ key }) => key === value)?.key ?? 'all'

/** Se vende y queda poco o nada. Misma regla que useLowStockCount, que arma el aviso del inicio. */
export const needsRestock = (product: ProductType, threshold: number) =>
  product.is_active && !product.is_out_of_stock && isLowStock(product, threshold)

/** "Queda poco" al lado de la cantidad. En 0 ya dice que no hay. */
export const isRunningLow = (product: ProductType, threshold: number) =>
  !isSoldOut(product) && isLowStock(product, threshold)

export function matchesFilter(
  product: ProductType,
  filter: ProductFilter,
  threshold: number
): boolean {
  if (filter === 'deleted') return !!product.deleted_at
  if (product.deleted_at) return false
  switch (filter) {
    case 'active':
      return product.is_active
    case 'paused':
      return !product.is_active
    case 'out_of_stock':
      return isSoldOut(product)
    case 'low_stock':
      return needsRestock(product, threshold)
    case 'no_image':
      return !product.image_url
    default:
      return true
  }
}

export const matchesBrand = (product: ProductType, brand: string) =>
  brand === '' || (brand === NO_BRAND ? !product.brand : product.brand === brand)

export type ProductOrder = 'name' | 'price' | 'newest'

export const PRODUCT_ORDERS: { key: ProductOrder; label: string }[] = [
  { key: 'name', label: 'Por nombre' },
  { key: 'price', label: 'Por precio' },
  { key: 'newest', label: 'Últimos cargados' },
]

/** Los que no tienen precio van primero: es lo que falta cargar. */
export function sortProducts(products: ProductType[], order: string | null): ProductType[] {
  if (order === 'price') return [...products].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))
  if (order === 'newest') {
    return [...products].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  }
  return products
}
