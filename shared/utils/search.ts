type Searchable = { name: string; description?: string | null; brand?: string | null }

/** Minúsculas y sin acentos, para comparar lo que se escribe con lo cargado. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * Filtra por nombre, marca y descripción: tienen que estar todas las palabras, en cualquier orden.
 * Primero van los que coinciden sin mirar la descripción; el resto conserva el orden recibido.
 */
export function searchProducts<T extends Searchable>(products: T[], query: string): T[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return products

  const byNameOrBrand: T[] = []
  const byDescription: T[] = []
  for (const product of products) {
    const brand = normalize(product.brand ?? '')
    // La marca va también sin espacios ni signos: "7up" encuentra "7 Up"
    const main = `${normalize(product.name)} ${brand} ${brand.replace(/[^\p{L}\p{N}]/gu, '')}`
    const full = `${main} ${normalize(product.description ?? '')}`
    if (!words.every((word) => full.includes(word))) continue
    if (words.every((word) => main.includes(word))) byNameOrBrand.push(product)
    else byDescription.push(product)
  }
  return [...byNameOrBrand, ...byDescription]
}
