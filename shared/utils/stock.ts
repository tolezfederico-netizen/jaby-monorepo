import { MAX_ITEM_QUANTITY } from '../schemas/order'
import type { ProductType } from '../types'

type StockFields = Pick<ProductType, 'is_out_of_stock' | 'stock'>

/** Marcado "Agotado" a mano, o con el stock en 0. Sin stock cargado (null) no se controla. */
export function isSoldOut(product: StockFields): boolean {
  return product.is_out_of_stock || product.stock === 0
}

/** Cuántas unidades se pueden reservar de un producto. */
export function getMaxQuantity(product: StockFields): number {
  if (isSoldOut(product)) return 0
  return Math.min(product.stock ?? MAX_ITEM_QUANTITY, MAX_ITEM_QUANTITY)
}

/** Con el umbral o menos, incluido el 0. Un producto sin control nunca tiene stock bajo. */
export function isLowStock(product: StockFields, threshold: number): boolean {
  return product.stock != null && product.stock <= threshold
}

/** "Últimas 3 unidades", o null si no corresponde avisar. */
export function getLastUnitsLabel(product: StockFields, threshold: number): string | null {
  if (isSoldOut(product) || !isLowStock(product, threshold)) return null
  return product.stock === 1 ? 'Última unidad' : `Últimas ${product.stock} unidades`
}
