type Searchable = { name: string; description?: string | null }

/** Minúsculas y sin acentos, para comparar lo que se escribe con lo cargado. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * Filtra por nombre y descripción: tienen que estar todas las palabras, en cualquier orden.
 * Primero van los que coinciden solo con el nombre; el resto conserva el orden recibido.
 */
export function searchProducts<T extends Searchable>(products: T[], query: string): T[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return products

  const byName: T[] = []
  const byDescription: T[] = []
  for (const product of products) {
    const name = normalize(product.name)
    const full = `${name} ${normalize(product.description ?? '')}`
    if (!words.every((word) => full.includes(word))) continue
    if (words.every((word) => name.includes(word))) byName.push(product)
    else byDescription.push(product)
  }
  return [...byName, ...byDescription]
}
