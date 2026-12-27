import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import type { CategoryType, ProductType } from '@jaby/shared'
import {
  COLUMNS,
  compareSheet,
  groupChanges,
  MAX_CREATED,
  parseNumber,
  type Field,
} from './catalogSheet'
import { buildWorkbook, readWorkbook } from './catalogSheetFile'

const CATEGORIES = [
  { id: 'c1', name: 'Sin Alcohol' },
  { id: 'c2', name: 'Snacks' },
] as CategoryType[]

const product = (id: string, name: string, extra: Partial<ProductType> = {}): ProductType => ({
  id,
  name,
  description: null,
  price: 2500,
  category_id: 'c1',
  brand: null,
  stock: null,
  is_active: true,
  is_featured: false,
  is_out_of_stock: false,
  ...extra,
})

const PRODUCTS = [
  product('lata', 'Pepsi', { description: 'Lata', brand: 'Pepsi Co', stock: 10 }),
  product('medio', 'Pepsi', { description: '500ml', brand: 'Pepsi Co', price: 2999.97 }),
  product('lays', 'Lays', { category_id: 'c2', price: null }),
]

type Edit = (tools: {
  sheet: ExcelJS.Worksheet
  /** Escribe en la fila de ese código */
  set: (code: string, field: Field, value: ExcelJS.CellValue) => void
  /** Agrega una fila sin código */
  add: (values: Partial<Record<Field, ExcelJS.CellValue>>) => void
}) => void

const columnOf = (field: Field) => COLUMNS.findIndex((column) => column.field === field) + 1

/** Baja la planilla, la edita, la guarda, la vuelve a leer y la compara con la base de `now`. */
async function upload(
  edit: Edit,
  { products = PRODUCTS, now = products }: { products?: ProductType[]; now?: ProductType[] } = {}
) {
  const workbook = new ExcelJS.Workbook()
  buildWorkbook(workbook, products, CATEGORIES)
  const sheet = workbook.getWorksheet('Productos')!
  edit({
    sheet,
    set: (code, field, value) =>
      sheet.eachRow((row) => {
        if (row.getCell(8).value === code) row.getCell(columnOf(field)).value = value
      }),
    add: (values) => {
      sheet.addRow(COLUMNS.map(({ field }) => values[field] ?? null))
    },
  })
  const saved = new ExcelJS.Workbook()
  await saved.xlsx.load(await workbook.xlsx.writeBuffer())
  return compareSheet(readWorkbook(saved), now, CATEGORIES)
}

const summary = ({ changes }: Awaited<ReturnType<typeof upload>>) =>
  changes.map(({ productId, field, before, after }) => [productId, field, before, after])

describe('cambios', () => {
  it('sin editar no hay nada, tampoco con centavos ni sin precio', async () => {
    expect(await upload(() => {})).toEqual({
      changes: [],
      created: [],
      problems: [],
      missingCategories: [],
      alreadyLoaded: 0,
      cleared: 0,
      leftOut: 0,
    })
  })

  it('toma lo editado, y lo manda junto por producto con el valor de hoy', async () => {
    const result = await upload(({ set }) => {
      set('lata', 'price', '$ 3.100,50')
      set('lata', 'stock', { formula: '5+7', result: 12 })
      set('lays', 'price', 1800.456)
      set('lays', 'category', 'sin alcohol')
    })
    expect(result.problems).toEqual([])
    expect(groupChanges(result.changes)).toEqual([
      { id: 'lata', before: { price: 2500, stock: 10 }, after: { price: 3100.5, stock: 12 } },
      {
        id: 'lays',
        before: { category_id: 'c2', price: null },
        after: { category_id: 'c1', price: 1800.46 },
      },
    ])
  })

  it('una planilla vieja no pisa el stock que descontaron las reservas', async () => {
    const now = [{ ...PRODUCTS[0], stock: 4 }, PRODUCTS[1], PRODUCTS[2]]
    expect(summary(await upload(({ set }) => set('lata', 'price', 3000), { now }))).toEqual([
      ['lata', 'price', 2500, 3000],
    ])
  })

  it('marca como conflicto lo que también cambió en la base', async () => {
    const now = [{ ...PRODUCTS[0], stock: 4 }, PRODUCTS[1], PRODUCTS[2]]
    const { changes } = await upload(({ set }) => set('lata', 'stock', 20), { now })
    expect(changes).toMatchObject([{ before: 4, after: 20, isConflict: true }])
  })

  it('no repite lo que ya se aplicó', async () => {
    const now = [{ ...PRODUCTS[0], price: 3000 }, PRODUCTS[1], PRODUCTS[2]]
    expect(summary(await upload(({ set }) => set('lata', 'price', 3000), { now }))).toEqual([])
  })

  it('resalta un precio que puede ser un error de tipeo', async () => {
    const { changes } = await upload(({ set }) => {
      set('lata', 'price', 25000)
      set('medio', 'price', 3500)
    })
    expect(changes.map((change) => change.warning)).toEqual(['Sube 900%', null])
  })

  it('una celda vacía o una fila borrada no cambian nada', async () => {
    const result = await upload(({ sheet, set }) => {
      set('lata', 'description', null)
      set('lata', 'stock', '  ')
      sheet.spliceRows(3, 1)
    })
    expect(result).toMatchObject({ changes: [], problems: [], cleared: 2 })
  })

  it('explica lo que no se puede leer', async () => {
    const { changes, problems } = await upload(({ sheet, set }) => {
      set('lata', 'price', '1,500')
      set('lata', 'stock', -1)
      set('lata', 'name', new Date())
      // Excel cambia el formato al convertirla
      sheet.getCell('A2').numFmt = 'd-mmm'
      set('medio', 'price', 0)
      set('lays', 'price', { error: '#REF!' })
      sheet.getRow(4).getCell(7).value = 'Pausado'
    })
    expect(changes).toEqual([])
    expect(problems.map(({ row, message }) => [row, message.slice(0, 22)])).toEqual([
      [2, 'Excel convirtió una ce'],
      [2, 'El precio "1,500" no s'],
      [2, 'El stock "-1" no es vá'],
      [3, 'El precio tiene que se'],
      [4, 'Hay una celda con erro'],
      [4, 'El estado no se cambia'],
    ])
  })

  it('un código repetido, ajeno o de un producto eliminado no se aplica', async () => {
    const now = [PRODUCTS[0], PRODUCTS[1], { ...PRODUCTS[2], deleted_at: '2026-12-27' }]
    const { changes, problems } = await upload(
      ({ sheet, set }) => {
        set('lays', 'price', 9)
        sheet.addRow(['Copia', null, null, 'Snacks', 1, null, null, 'lata'])
        sheet.addRow(['Ajena', null, null, 'Snacks', 1, null, null, 'otro'])
      },
      { now }
    )
    expect(changes).toEqual([])
    expect(problems.map((problem) => problem.message.slice(0, 20))).toEqual([
      'El mismo código está',
      'Se eliminó después d',
      'El código no es de e',
    ])
  })
})

describe('marcas', () => {
  it('queda como está escrita en los otros productos', async () => {
    const result = await upload(({ set }) => set('lays', 'brand', 'PEPSI-CO'))
    expect(summary(result)).toEqual([['lays', 'brand', null, 'Pepsi Co']])
  })

  it('se corrige cambiándola en todos, y si falta alguno avisa', async () => {
    const all = await upload(({ set }) => {
      set('lata', 'brand', 'PepsiCo')
      set('medio', 'brand', 'PepsiCo')
    })
    expect(summary(all)).toEqual([
      ['lata', 'brand', 'Pepsi Co', 'PepsiCo'],
      ['medio', 'brand', 'Pepsi Co', 'PepsiCo'],
    ])

    const one = await upload(({ set }) => set('lata', 'brand', 'PepsiCo'))
    expect(one.changes).toEqual([])
    expect(one.problems[0].message).toContain('queda como "Pepsi Co"')
  })
})

describe('productos nuevos', () => {
  it('se arman con lo que tiene la fila', async () => {
    const { created, problems } = await upload(({ add }) => {
      add({ name: 'Doritos', category: 'SNACKS', price: 3500, brand: 'Frito', stock: 0 })
      add({ name: 'Pepsi', description: '2L', category: 'Sin Alcohol', price: '5.000' })
    })
    expect(problems).toEqual([])
    expect(created.map(({ sent, note }) => [sent, note])).toEqual([
      [{ name: 'Doritos', category_id: 'c2', price: 3500, brand: 'Frito', stock: 0 }, null],
      [
        { name: 'Pepsi', description: '2L', category_id: 'c1', price: 5000 },
        'Ya hay otro con ese nombre (Lata, 500ml).',
      ],
    ])
  })

  it('no duplica el que ya está, y avisa si hay uno eliminado', async () => {
    const now = [...PRODUCTS, product('viejo', 'Tita', { deleted_at: '2026-12-27' })]
    const result = await upload(
      ({ add }) => {
        add({ name: 'PEPSI ', description: 'lata', category: 'Snacks', price: 1 })
        add({ name: 'Tita', category: 'Snacks', price: 1 })
      },
      { now }
    )
    expect(result.alreadyLoaded).toBe(1)
    expect(result.created.map(({ note }) => note)).toEqual([expect.stringContaining('Eliminados')])
  })

  it('dice qué falta, y junta las categorías que no existen', async () => {
    const { created, problems, missingCategories } = await upload(({ add }) => {
      add({ category: 'Snacks', price: 1 })
      add({ name: 'A' })
      add({ name: 'B', category: 'Vinos', price: 1 })
      add({ name: 'C', category: 'vinos', price: 1 })
      add({ name: 'b', category: 'Snacks', price: 1 })
    })
    expect(created).toEqual([])
    expect(problems.map((problem) => problem.message)).toEqual([
      'Falta el nombre del producto.',
      'Falta el precio.',
      'Falta la categoría.',
      'Es igual al de la fila 7: mismo nombre y misma descripción.',
    ])
    expect(missingCategories).toEqual([{ name: 'Vinos', rows: 2 }])
  })

  it('lo que pasa el máximo queda para otra vez', async () => {
    const { created, leftOut } = await upload(({ add }) => {
      for (let i = 0; i < MAX_CREATED + 5; i++) add({ name: `P${i}`, category: 'Snacks', price: 1 })
    })
    expect([created.length, leftOut]).toEqual([MAX_CREATED, 5])
  })
})

it('sirve con columnas cambiadas de lugar, y rechaza otro archivo', async () => {
  const result = await upload(({ sheet, set }) => {
    set('lata', 'price', 3000)
    sheet.name = 'Hoja 1'
    sheet.spliceColumns(3, 1)
    sheet.spliceRows(1, 0, ['Mi negocio'])
  })
  expect(summary(result)).toEqual([['lata', 'price', 2500, 3000]])

  const other = new ExcelJS.Workbook()
  other.addWorksheet('Productos').addRow(['Producto', 'Precio'])
  expect(() => readWorkbook(other)).toThrow('no es una planilla bajada desde acá')
})

it('lee los números como se escriben acá, sin adivinar', () => {
  expect(['12.500', '12.500,50', '$ 900', '7,5', '10.50', '1,500', '12 mil', ''].map(parseNumber))
    // 1,500 puede ser mil quinientos o uno y medio
    .toEqual([12500, 12500.5, 900, 7.5, 10.5, null, null, null])
})
