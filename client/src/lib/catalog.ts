import { isSoldOut, type ProductType } from '@jaby/shared'

// Orden, marcas, variantes y relacionados del catálogo y la ficha

export const SORT_ORDERS = ['precio', 'precio-desc', 'novedades'] as const
export type SortOrder = (typeof SORT_ORDERS)[number]

export function isSortOrder(value: string | null): value is SortOrder {
  return SORT_ORDERS.includes(value as SortOrder)
}

/** Sin orden, queda el que venía. Los que no tienen precio van al final. */
export function sortProducts<T extends Pick<ProductType, 'price' | 'created_at'>>(
  products: T[],
  order: SortOrder | null
): T[] {
  if (!order) return products
  if (order === 'novedades') {
    const time = (product: T) => (product.created_at ? Date.parse(product.created_at) : 0)
    return [...products].sort((a, b) => time(b) - time(a))
  }
  const direction = order === 'precio' ? 1 : -1
  return [...products].sort((a, b) => {
    if (a.price == null || b.price == null) return Number(a.price == null) - Number(b.price == null)
    return (a.price - b.price) * direction
  })
}

/** Las marcas cargadas, sin repetir. La base ya las escribe siempre igual. */
export function getBrands(products: Pick<ProductType, 'brand'>[]): string[] {
  const brands = new Set(products.flatMap(({ brand }) => (brand ? [brand] : [])))
  return [...brands].sort((a, b) => a.localeCompare(b, 'es'))
}

const nameKey = ({ name }: Pick<ProductType, 'name'>) => name.trim().toLocaleLowerCase('es')

/** Los productos con el mismo nombre, incluido este. Vacío si no tiene otros. */
export function getVariants(product: ProductType, products: ProductType[]): ProductType[] {
  const variants = products.filter(
    (other) =>
      nameKey(other) === nameKey(product) &&
      (other.id === product.id || other.is_active || isSoldOut(other))
  )
  return variants.length > 1 ? variants : []
}

/** De la misma categoría y que se puedan reservar; primero los de la misma marca. */
export function getRelated(product: ProductType, products: ProductType[], max = 4): ProductType[] {
  const candidates = products.filter(
    (other) =>
      other.category_id === product.category_id &&
      nameKey(other) !== nameKey(product) &&
      other.is_active &&
      !isSoldOut(other)
  )
  const sameBrand = (other: ProductType) => Boolean(product.brand) && other.brand === product.brand
  return [...candidates.filter(sameBrand), ...candidates.filter((o) => !sameBrand(o))].slice(0, max)
}
