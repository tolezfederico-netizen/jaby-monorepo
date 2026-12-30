import { needsDocument } from '../lib/orderAge'
import { useCategories } from './useCategories'
import type { OrderWithItemsType } from './useOrders'
import { useAllProducts } from './useProducts'

/** Para saber si una reserva lleva algo para mayores de 18. */
export function useNeedsDocument() {
  const products = useAllProducts()
  const categories = useCategories()
  return {
    check: (order: OrderWithItemsType) =>
      needsDocument(order, products.data ?? [], categories.data ?? []),
    /** No se pudo saber: hay que decirlo, no callarlo. */
    isUnknown: (products.isError && !products.data) || (categories.isError && !categories.data),
  }
}
