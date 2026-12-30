import type { AgeRestrictionType } from '@jaby/shared'

interface AgeOrder {
  order_items: { product_id: string | null }[]
}

/**
 * Si hay que pedir el documento al entregar. Sale de la categoría que el producto tiene hoy; una sin
 * definir lo pide por las dudas, como el checkout. De un producto borrado no se puede saber.
 */
export function needsDocument(
  order: AgeOrder,
  products: { id: string; category_id?: string | null }[],
  categories: { id: string; age_restriction?: AgeRestrictionType | null }[]
): boolean {
  return order.order_items.some((item) => {
    const product = products.find(({ id }) => id === item.product_id)
    const category = product && categories.find(({ id }) => id === product.category_id)
    return !!category && category.age_restriction !== 'none'
  })
}
