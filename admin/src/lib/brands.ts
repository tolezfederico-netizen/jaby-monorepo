import type { ProductType } from '@jaby/shared'

export const MAX_BRAND_LENGTH = 40

/** Valor del filtro "Sin marca". No choca con ninguna: la base les recorta los espacios. */
export const NO_BRAND = ' '

/** Las marcas cargadas, sin repetir. La base ya las guarda siempre escritas igual. */
export function getBrands(products: ProductType[]): string[] {
  const brands = new Set(products.flatMap((product) => product.brand ?? []))
  return [...brands].sort((a, b) => a.localeCompare(b, 'es'))
}
