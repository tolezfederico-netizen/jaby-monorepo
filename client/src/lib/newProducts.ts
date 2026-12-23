import type { ProductType } from '@jaby/shared'

export const NEW_PRODUCT_DAYS = 14

/**
 * Ids de los productos con la etiqueta "Nuevo": los cargados en los últimos 14 días. Si son más de
 * la mitad del catálogo no se marca ninguno: es un comercio recién cargado y la etiqueta no dice
 * nada.
 */
export function getNewProductIds(
  products: Pick<ProductType, 'id' | 'created_at'>[],
  now = Date.now()
): Set<string> {
  const since = now - NEW_PRODUCT_DAYS * 24 * 60 * 60 * 1000
  const recent = products.filter((p) => p.created_at && Date.parse(p.created_at) >= since)
  return new Set(recent.length > products.length / 2 ? [] : recent.map((p) => p.id))
}
