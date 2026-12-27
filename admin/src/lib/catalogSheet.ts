import { isSoldOut, type CategoryType, type ProductType } from '@jaby/shared'
import { brandKey, MAX_BRAND_LENGTH, stripAccents } from './brands'

/**
 * Planilla de Excel del catálogo: qué cambió el dueño y qué productos agregó.
 *
 * Se comparan tres valores: el de la planilla, el que tenía al bajarla (en una hoja oculta) y el de hoy
 * en la base. Solo cuenta lo que se editó: si no, una planilla de hace tres días pisaría el stock que
 * descontaron las reservas. Las filas sin código son productos nuevos.
 *
 * El archivo se arma y se lee en catalogSheetFile.ts. Se aplica con apply_catalog_sheet, en la base.
 */
export type Field = 'name' | 'description' | 'brand' | 'category' | 'price' | 'stock'
export type Value = string | number | null

/** En el orden de la planilla. Al subirla se buscan por el título, en cualquier orden. */
export const COLUMNS: { field: Field; title: string; width: number }[] = [
  { field: 'name', title: 'Producto', width: 34 },
  { field: 'description', title: 'Descripción', width: 34 },
  { field: 'brand', title: 'Marca', width: 20 },
  { field: 'category', title: 'Categoría', width: 22 },
  { field: 'price', title: 'Precio', width: 13 },
  { field: 'stock', title: 'Stock', width: 9 },
]
export const STATUS_TITLE = 'Estado'
export const CODE_TITLE = 'Código'

export const fieldTitle = (field: Field) => COLUMNS.find((column) => column.field === field)!.title

/** Los máximos de apply_catalog_sheet por vez. */
export const MAX_CHANGED = 3000
export const MAX_CREATED = 1000
const MAX_PRICE = 99_999_999.99
const MAX_STOCK = 99_999

export interface CatalogRow {
  code: string
  status: string
  values: Record<Field, Value>
}

/** Lo que había en una celda: un valor, o por qué no se puede leer. */
export type Cell = { value: Value; error?: undefined } | { value?: undefined; error: string }

export interface SheetRow {
  /** El número de fila que muestra Excel */
  row: number
  code: string
  status: string
  cells: Partial<Record<Field, Cell>>
}

export interface Sheet {
  rows: SheetRow[]
  /** Por código, cómo estaba todo al bajarla */
  originals: Map<string, { status: string; values: Partial<Record<Field, Value>> }>
}

/** Los nombres de columna que espera apply_catalog_sheet. */
type SentField = Exclude<Field, 'category'> | 'category_id'

export interface SheetChange {
  /** Incluye el valor de hoy: si cambia en la base, la casilla vuelve a su estado inicial */
  key: string
  row: number
  productId: string
  name: string
  /** Para distinguir dos con el mismo nombre */
  description: string | null
  field: Field
  before: Value
  after: Value
  /** También cambió en la base después de bajar la planilla: viene destildado */
  isConflict: boolean
  /** "Sube 900%": tanto que puede ser un error de tipeo */
  warning: string | null
  sent: { field: SentField; before: Value; after: Value }
}

export interface NewProduct {
  key: string
  row: number
  category: string
  /** Algo para mirar antes de cargarlo: hay uno parecido o uno eliminado */
  note: string | null
  sent: {
    name: string
    description?: string
    brand?: string
    category_id: string
    price: number
    stock?: number
  }
}

export interface SheetProblem {
  row: number
  name: string
  message: string
}

export interface SheetComparison {
  changes: SheetChange[]
  created: NewProduct[]
  problems: SheetProblem[]
  /** Categorías que nombra la planilla y no existen, con cuántas filas las usan */
  missingCategories: { name: string; rows: number }[]
  /** Filas sin código de un producto que ya está: no se duplica */
  alreadyLoaded: number
  /** Celdas que tenían un dato y quedaron vacías: no se tocan */
  cleared: number
  /** Productos que no entran en una sola vez */
  leftOut: number
}

/** Saltos de línea, espacios de los bordes y espacios raros, que Excel puede cambiar solo. */
export function cleanText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .trim()
}

const cleanOrNull = (text: string | null | undefined) => (text ? cleanText(text) || null : null)

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Para comparar títulos y categorías. */
export const textKey = (text: string) => stripAccents(collapse(text)).toLowerCase()

/**
 * Dos productos son el mismo si coinciden el nombre y la descripción: "Pepsi" (Lata) y "Pepsi" (500ml)
 * son dos. La misma regla está en `product_key`, en la base: si cambia una, cambiar la otra.
 */
export const productKey = (name: string, description: string | null | undefined) =>
  `${textKey(name)}|${textKey(description ?? '')}`

const getStatus = (product: ProductType) =>
  !product.is_active ? 'Pausado' : isSoldOut(product) ? 'Agotado' : 'Activo'

/** El catálogo como filas de la planilla, en el orden recibido. */
export function getCatalogRows(products: ProductType[], categories: CategoryType[]): CatalogRow[] {
  const names = new Map(categories.map((category) => [category.id, cleanText(category.name)]))
  return products.map((product) => ({
    code: product.id,
    status: getStatus(product),
    values: {
      name: cleanOrNull(product.name),
      description: cleanOrNull(product.description),
      brand: cleanOrNull(product.brand),
      category: names.get(product.category_id) ?? null,
      price: product.price ?? null,
      stock: product.stock ?? null,
    },
  }))
}

/**
 * Un número escrito como texto, a la argentina: "$ 12.500", "12.500,50". Null si no se entiende:
 * "1,500" puede ser mil quinientos o uno y medio, y no se adivina.
 */
export function parseNumber(text: string): number | null {
  const clean = text.replace(/[$\s]/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(clean) || /^\d+(,\d{1,2})?$/.test(clean)) {
    return Number(clean.replace(/\./g, '').replace(',', '.'))
  }
  return /^\d+\.\d{1,2}$/.test(clean) ? Number(clean) : null
}

/** Valida lo escrito y lo deja como se va a guardar. */
function parseValue(field: Field, value: string | number): { value: Value } | { error: string } {
  if (field === 'price') {
    const price = typeof value === 'number' ? value : parseNumber(value)
    if (price === null || !Number.isFinite(price)) {
      return { error: `El precio "${value}" no se entiende: escribí solo el número.` }
    }
    // Una fórmula puede dar más decimales
    const rounded = Math.round(price * 100) / 100
    if (rounded <= 0) return { error: 'El precio tiene que ser mayor que 0.' }
    if (rounded > MAX_PRICE) return { error: 'El precio es demasiado alto.' }
    return { value: rounded }
  }
  if (field === 'stock') {
    const stock = typeof value === 'number' ? value : parseNumber(value)
    if (stock === null || !Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK) {
      return { error: `El stock "${value}" no es válido: va un número entero de 0 a 99.999.` }
    }
    return { value: stock }
  }

  const text =
    field === 'description' ? cleanText(String(value)) : collapse(cleanText(String(value)))
  if (field === 'brand' && text.length > MAX_BRAND_LENGTH) {
    return { error: `La marca puede tener hasta ${MAX_BRAND_LENGTH} caracteres.` }
  }
  return { value: text }
}

/** A partir de más del doble o menos de la mitad. */
function getPriceWarning(before: Value, after: Value): string | null {
  if (typeof before !== 'number' || typeof after !== 'number' || before <= 0) return null
  if (after <= before * 2 && after >= before / 2) return null
  const percentage = Math.round((after / before - 1) * 100)
  return `${percentage > 0 ? 'Sube' : 'Baja'} ${Math.abs(percentage).toLocaleString('es-AR')}%`
}

export function compareSheet(
  { rows, originals }: Sheet,
  /** Con los eliminados: sirven para avisar */
  allProducts: ProductType[],
  categories: CategoryType[]
): SheetComparison {
  const products = allProducts.filter((product) => !product.deleted_at)
  const productsById = new Map(products.map((product) => [product.id, product]))
  const currentRows = new Map(getCatalogRows(products, categories).map((row) => [row.code, row]))

  const problems: SheetProblem[] = []
  const missing = new Map<string, { name: string; rows: number }>()
  let cleared = 0

  const addProblem = (row: SheetRow, message: string) =>
    problems.push({
      row: row.row,
      name: String(row.cells.name?.value || 'Fila sin nombre'),
      message,
    })

  /** Null si no existe: queda anotada entre las que faltan. */
  const findCategory = (name: string): CategoryType | null => {
    const found =
      categories.find((category) => cleanText(category.name) === name) ??
      categories.find((category) => textKey(category.name) === textKey(name))
    if (found) return found
    const entry = missing.get(textKey(name)) ?? { name, rows: 0 }
    missing.set(textKey(name), { ...entry, rows: entry.rows + 1 })
    return null
  }

  // 1. Qué fila es de qué producto
  const newRows: SheetRow[] = []
  const rowsByCode = new Map<string, SheetRow[]>()
  for (const row of rows) {
    if (row.code === '') newRows.push(row)
    else rowsByCode.set(row.code, [...(rowsByCode.get(row.code) ?? []), row])
  }

  const edited: { row: SheetRow; product: ProductType; values: Partial<Record<Field, Value>> }[] =
    []
  for (const [code, sameCode] of rowsByCode) {
    const row = sameCode[0]
    if (sameCode.length > 1) {
      const numbers = sameCode.map((item) => item.row).join(', ')
      addProblem(
        row,
        `El mismo código está en las filas ${numbers} y no se aplica ninguna. Dejá una sola, o borrales el código a las que sean productos nuevos.`
      )
      continue
    }
    const original = originals.get(code)
    if (!original) {
      addProblem(
        row,
        'El código no es de esta planilla. Si el producto es nuevo, dejalo vacío; si no, bajá una planilla nueva.'
      )
      continue
    }

    const values: Partial<Record<Field, Value>> = {}
    for (const { field } of COLUMNS) {
      const cell = row.cells[field]
      if (!cell) continue // borró la columna
      if (cell.error !== undefined) {
        addProblem(row, cell.error)
        continue
      }
      const before = original.values[field] ?? null
      if (cell.value === null || cell.value === '') {
        if (before !== null) cleared++
        continue
      }
      if (String(cell.value) === String(before ?? '')) continue
      const parsed = parseValue(field, cell.value)
      if ('error' in parsed) addProblem(row, parsed.error)
      else if (parsed.value !== before) values[field] = parsed.value
    }
    const hasStatusChange = row.status !== '' && textKey(row.status) !== textKey(original.status)
    if (Object.keys(values).length === 0 && !hasStatusChange) continue

    const product = productsById.get(code)
    if (!product) {
      addProblem(row, 'Se eliminó después de bajar la planilla.')
      continue
    }
    if (hasStatusChange) {
      addProblem(row, 'El estado no se cambia desde la planilla: hacelo en Productos.')
    }
    edited.push({ row, product, values })
  }

  // 2. Cómo se escribe cada marca. La base deja la forma ya cargada, salvo que se corrijan todos los
  // productos que la tienen.
  const brandForms = new Map<string, string>()
  const editedBrands = new Map(
    edited.flatMap(({ product, values }) =>
      values.brand ? [[product.id, String(values.brand)] as const] : []
    )
  )
  for (const { id, brand } of products) {
    if (brand && !editedBrands.has(id)) brandForms.set(brandKey(brand), brand)
  }
  const getBrandForm = (brand: string) => {
    const key = brandKey(brand)
    if (!brandForms.has(key)) brandForms.set(key, brand)
    return brandForms.get(key)!
  }

  // 3. Cambios
  const changes: SheetChange[] = []
  for (const { row, product, values } of edited) {
    const current = currentRows.get(product.id)!.values
    const original = originals.get(product.id)!.values

    for (const { field } of COLUMNS) {
      let after = values[field] ?? null
      if (after === null) continue
      const before = current[field]
      let sent: SheetChange['sent']

      if (field === 'category') {
        const category = findCategory(String(after))
        if (!category || category.id === product.category_id) continue
        after = cleanText(category.name)
        sent = { field: 'category_id', before: product.category_id, after: category.id }
      } else {
        if (field === 'brand') {
          const written = String(after)
          after = getBrandForm(written)
          if (after === before && written !== before) {
            addProblem(
              row,
              `La marca queda como "${after}", igual que en los otros productos. Para corregir cómo está escrita, cambiala en todos.`
            )
          }
        }
        sent = { field, before: product[field] ?? null, after }
      }
      if (after === before) continue // ya está así

      changes.push({
        key: `${product.id}:${field}:${before}`,
        row: row.row,
        productId: product.id,
        name: product.name,
        description: current.description as string | null,
        field,
        before,
        after,
        isConflict: before !== (original[field] ?? null),
        warning: field === 'price' ? getPriceWarning(before, after) : null,
        sent,
      })
    }
  }

  // 4. Productos nuevos
  const loadedKeys = new Set(products.map((p) => productKey(p.name, p.description)))
  const deletedKeys = new Set(
    allProducts.filter((p) => p.deleted_at).map((p) => productKey(p.name, p.description))
  )
  const descriptionsByName = new Map<string, string[]>()
  for (const { name, description } of products) {
    const key = textKey(name)
    const others = descriptionsByName.get(key) ?? []
    descriptionsByName.set(key, [...others, cleanOrNull(description) ?? 'sin descripción'])
  }

  const created: NewProduct[] = []
  const rowsByKey = new Map<string, number>()
  let alreadyLoaded = 0
  for (const row of newRows) {
    const values: Partial<Record<Field, Value>> = {}
    let hasProblem = false
    const fail = (message: string) => {
      hasProblem = true
      addProblem(row, message)
    }
    const cellErrors: string[] = []
    for (const { field } of COLUMNS) {
      const cell = row.cells[field]
      if (cell?.error !== undefined) cellErrors.push(cell.error)
      if (!cell || cell.error !== undefined || cell.value === null || cell.value === '') continue
      const parsed = parseValue(field, cell.value)
      if ('error' in parsed) cellErrors.push(parsed.error)
      else values[field] = parsed.value
    }

    const name = values.name ? String(values.name) : null
    const description = values.description ? String(values.description) : undefined
    const key = productKey(name ?? '', description)
    if (name && loadedKeys.has(key)) {
      alreadyLoaded++
      continue
    }

    cellErrors.forEach(fail)
    if (!name && !row.cells.name?.error) fail('Falta el nombre del producto.')
    if (name && rowsByKey.has(key)) {
      fail(`Es igual al de la fila ${rowsByKey.get(key)}: mismo nombre y misma descripción.`)
    }
    if (name && !rowsByKey.has(key)) rowsByKey.set(key, row.row)
    if (values.price === undefined && !row.cells.price?.error && !row.cells.price?.value) {
      fail('Falta el precio.')
    }
    if (!values.category && !row.cells.category?.error) fail('Falta la categoría.')
    const category = values.category ? findCategory(String(values.category)) : null
    if (hasProblem || !name || !category) continue

    const similar = descriptionsByName.get(textKey(name))
    created.push({
      key: `new:${key}`,
      row: row.row,
      category: category.name,
      note: deletedKeys.has(key)
        ? 'Hay uno igual en Eliminados: quizás te conviene recuperarlo.'
        : similar
          ? `Ya hay otro con ese nombre (${similar.slice(0, 3).join(', ')}).`
          : null,
      sent: {
        name,
        ...(description && { description }),
        ...(values.brand && { brand: getBrandForm(String(values.brand)) }),
        category_id: category.id,
        price: Number(values.price),
        ...(values.stock != null && { stock: Number(values.stock) }),
      },
    })
  }

  // 5. Lo que no entra queda para otra vez: al subir de nuevo la misma planilla, lo ya aplicado se saltea
  const changedIds = [...new Set(changes.map((change) => change.productId))]
  const allowedIds = new Set(changedIds.slice(0, MAX_CHANGED))

  return {
    changes: changes.filter((change) => allowedIds.has(change.productId)),
    created: created.slice(0, MAX_CREATED),
    problems: problems.sort((a, b) => a.row - b.row),
    missingCategories: [...missing.values()],
    alreadyLoaded,
    cleared,
    leftOut: changedIds.length - allowedIds.size + Math.max(created.length - MAX_CREATED, 0),
  }
}

/** Los cambios elegidos como los recibe apply_catalog_sheet: uno por producto. */
export function groupChanges(changes: SheetChange[]) {
  const byProduct = new Map<
    string,
    { id: string; before: Record<string, Value>; after: Record<string, Value> }
  >()
  for (const { productId, sent } of changes) {
    const entry = byProduct.get(productId) ?? { id: productId, before: {}, after: {} }
    entry.before[sent.field] = sent.before
    entry.after[sent.field] = sent.after
    byProduct.set(productId, entry)
  }
  return [...byProduct.values()]
}
