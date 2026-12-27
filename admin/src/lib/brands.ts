import type { ProductType } from '@jaby/shared'

export const MAX_BRAND_LENGTH = 40

/** Valor del filtro "Sin marca". No choca con ninguna: la base les recorta los espacios. */
export const NO_BRAND = ' '

/** Las marcas cargadas, sin repetir. La base ya las guarda siempre escritas igual. */
export function getBrands(products: ProductType[]): string[] {
  const brands = new Set(products.flatMap((product) => product.brand ?? []))
  return [...brands].sort((a, b) => a.localeCompare(b, 'es'))
}

const ACCENTED = 'áàäâÁÀÄÂéèëêÉÈËÊíìïîÍÌÏÎóòöôÓÒÖÔúùüûÚÙÜÛçÇÑ'
const PLAIN = 'aaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuuuuccñ'

/** Igual que en la base: la ñ sí distingue. */
export const stripAccents = (text: string) =>
  text.replace(/[^ -~]/g, (letter) => PLAIN[ACCENTED.indexOf(letter)] ?? letter)

/**
 * Dos marcas son la misma si solo cambian mayúsculas, acentos, espacios o signos. La misma regla está
 * en `brand_key`, en la base: si cambia una, cambiar la otra.
 */
export const brandKey = (brand: string) =>
  stripAccents(brand)
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, '') || brand.toLowerCase()
