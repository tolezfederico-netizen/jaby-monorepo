import type { CellValue, Workbook, Worksheet } from 'exceljs'
import type { CategoryType, ProductType } from '@jaby/shared'
import {
  cleanText,
  CODE_TITLE,
  COLUMNS,
  getCatalogRows,
  STATUS_TITLE,
  textKey,
  type Cell,
  type Field,
  type Sheet,
  type SheetRow,
} from './catalogSheet'

const SHEET = 'Productos'
/** Los valores al bajarla. Sin esta hoja no se sabe qué se editó. */
const ORIGINALS_SHEET = '_originales'
const MAX_FILE_MB = 10

const HELP = [
  'Cada fila es un producto. Cambiá lo que necesites, guardá el archivo como Excel (.xlsx) y subilo desde Productos → Planilla.',
  'Antes de guardar vas a ver la lista de cambios, para revisarla y sacar los que no quieras.',
  'Solo se aplica lo que edites. El stock que se mueva por reservas mientras tanto no se pisa.',
  'Una celda vacía o una fila borrada no cambia nada: la planilla nunca elimina productos ni borra datos.',
  'Para cargar un producto nuevo, agregá una fila al final con nombre, categoría y precio, y dejá el código vacío. Entra pausado: subile la foto y activalo desde Productos.',
  'Si un producto viene en varias presentaciones, usá una fila para cada una con distinta descripción: "Lata", "500ml".',
  'La categoría tiene que existir. Si falta, creala antes en Categorías.',
  'Con el stock vacío, el producto queda sin control de stock: se puede reservar sin límite.',
  'Podés usar fórmulas en Precio y en Stock.',
  'Para corregir cómo está escrita una marca, cambiala en todos los productos que la tienen.',
  'Las columnas grises (Estado y Código) no se editan. El código identifica cada fila: no lo borres ni lo copies a otra.',
]

// Texto, también en las filas que se agreguen: si no, Excel convierte en fecha un nombre como "3-4"
const getFormat = (field: Field) => (field === 'price' ? '#,##0.00' : field === 'stock' ? '0' : '@')

const fill = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } }) as const

export function buildWorkbook(
  workbook: Workbook,
  products: ProductType[],
  categories: CategoryType[]
) {
  const titles = [...COLUMNS.map((column) => column.title), STATUS_TITLE, CODE_TITLE]
  const sheet = workbook.addWorksheet(SHEET, {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
  })
  sheet.columns = [
    ...COLUMNS.map(({ field, width }) => ({ width, style: { numFmt: getFormat(field) } })),
    { width: 11 },
    { width: 38 },
  ]
  const originals = workbook.addWorksheet(ORIGINALS_SHEET, { state: 'hidden' })

  const header = sheet.addRow(titles)
  header.height = 22
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle' }
    cell.fill = fill('FFE91E8C')
  })
  originals.addRow(titles)

  for (const { code, status, values } of getCatalogRows(products, categories)) {
    const data = [...COLUMNS.map(({ field }) => values[field]), status, code]
    const row = sheet.addRow(data)
    originals.addRow(data)
    COLUMNS.forEach(({ field }, index) => {
      row.getCell(index + 1).numFmt = getFormat(field)
    })
    for (const column of [titles.length - 1, titles.length]) {
      const cell = row.getCell(column)
      cell.font = { color: { argb: 'FF8A8A8A' }, size: 9 }
      cell.fill = fill('FFF0F0F0')
    }
  }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: sheet.rowCount, column: titles.length },
  }

  const help = workbook.addWorksheet('Ayuda', { views: [{ showGridLines: false }] })
  help.columns = [{ width: 100 }]
  help.addRow(['Cómo usar esta planilla']).font = { bold: true, size: 14 }
  const lines = [...HELP, `Categorías: ${categories.map(({ name }) => name).join(', ')}.`]
  for (const line of lines) {
    help.addRow([line]).getCell(1).alignment = { wrapText: true, vertical: 'top' }
  }
}

export async function downloadSheet(products: ProductType[], categories: CategoryType[]) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  buildWorkbook(workbook, products, categories)
  const buffer = await workbook.xlsx.writeBuffer()

  const now = new Date()
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `planilla-productos-${date}.xlsx`
  link.click()
  // Safari todavía la está leyendo si se libera enseguida
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function readCell(value: CellValue): Cell {
  if (value === null || value === undefined) return { value: null }
  if (typeof value === 'number') return { value }
  if (typeof value === 'string') return { value: cleanText(value) || null }
  if (typeof value === 'boolean') return { value: value ? 'VERDADERO' : 'FALSO' }
  if (value instanceof Date) {
    return {
      error: 'Excel convirtió una celda en fecha: ponele formato Texto y escribila de nuevo.',
    }
  }
  if ('error' in value) return { error: `Hay una celda con error (${value.error}).` }
  if ('richText' in value) return readCell(value.richText.map(({ text }) => text).join(''))
  // El texto de un enlace también puede venir con formato
  if ('hyperlink' in value) return readCell(value.text as CellValue)
  // Fórmula: vale el último resultado que guardó Excel
  if (value.result === undefined) {
    return {
      error: 'Hay una fórmula sin resultado: abrí el archivo en Excel, guardalo y subilo de nuevo.',
    }
  }
  return readCell(value.result)
}

const toText = (cell: Cell | undefined) => String(cell?.value ?? '')

/** En qué columna está cada título. Mira las primeras filas, por si agregaron algo arriba. */
function findTitles(sheet: Worksheet): { row: number; columns: Map<string, number> } | null {
  for (let row = 1; row <= Math.min(10, sheet.rowCount); row++) {
    const columns = new Map<string, number>()
    sheet.getRow(row).eachCell((cell, column) => {
      const title = textKey(toText(readCell(cell.value)))
      if (title !== '' && !columns.has(title)) columns.set(title, column)
    })
    if (columns.has(textKey(CODE_TITLE)) && columns.has(textKey(COLUMNS[0].title))) {
      return { row, columns }
    }
  }
  return null
}

function readRows(sheet: Worksheet): SheetRow[] | null {
  const titles = findTitles(sheet)
  if (!titles) return null

  const rows: SheetRow[] = []
  sheet.eachRow((row, number) => {
    if (number <= titles.row) return
    const read = (title: string) => {
      const column = titles.columns.get(textKey(title))
      return column === undefined ? undefined : readCell(row.getCell(column).value)
    }
    const cells: SheetRow['cells'] = {}
    for (const { field, title } of COLUMNS) {
      const cell = read(title)
      if (cell) cells[field] = cell
    }
    const code = toText(read(CODE_TITLE)).toLowerCase()
    const isEmpty = Object.values(cells).every((cell) => cell.value === null)
    if (isEmpty && code === '') return
    rows.push({ row: number, code, status: toText(read(STATUS_TITLE)), cells })
  })
  return rows
}

/** Los errores de acá y de readSheet se muestran tal cual. */
export function readWorkbook(workbook: Workbook): Sheet {
  const hidden = workbook.getWorksheet(ORIGINALS_SHEET)
  const originalRows = hidden && readRows(hidden)
  // Si le cambiaron el nombre a la hoja, sirve la primera con los mismos títulos
  const candidates = [
    workbook.getWorksheet(SHEET),
    ...workbook.worksheets.filter((sheet) => sheet.name !== ORIGINALS_SHEET),
  ]
  let rows: SheetRow[] | null = null
  for (const sheet of candidates) rows ??= sheet ? readRows(sheet) : null

  if (!originalRows || !rows) {
    throw new Error(
      'Este archivo no es una planilla bajada desde acá, o perdió una parte al guardarse. Bajá una nueva, editala y guardala como Excel (.xlsx).'
    )
  }

  return {
    rows,
    originals: new Map(
      originalRows.map(({ code, status, cells }) => [
        code,
        {
          status,
          values: Object.fromEntries(
            Object.entries(cells).map(([field, cell]) => [field, cell.value ?? null])
          ),
        },
      ])
    ),
  }
}

export async function readSheet(file: File): Promise<Sheet> {
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error(
      'Tiene que ser un archivo de Excel (.xlsx). Si es de otro tipo, usá "Guardar como" y elegí Libro de Excel.'
    )
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(
      `El archivo pesa más de ${MAX_FILE_MB} MB. Sacale imágenes u otras hojas y volvé a subirlo.`
    )
  }

  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(await file.arrayBuffer())
  } catch {
    throw new Error(
      'No se pudo abrir el archivo. Abrilo en Excel, guardalo de nuevo y volvé a subirlo.'
    )
  }
  return readWorkbook(workbook)
}
