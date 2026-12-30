import { isSoldOut, type ProductType } from '@jaby/shared'
import { needsRestock } from './productList'

export type StockTask = 'restock' | 'counter_sale' | 'count'

export const STOCK_TASKS: {
  key: StockTask
  /** En la dirección: ?tarea= */
  slug: string
  label: string
  column: string
  help: string
}[] = [
  {
    key: 'restock',
    slug: 'ingreso',
    label: 'Llegó mercadería',
    column: 'Cuánto llegó',
    help: 'Se suma a lo que hay.',
  },
  {
    key: 'counter_sale',
    slug: 'mostrador',
    label: 'Vendí en mostrador',
    column: 'Cuánto vendiste',
    help: 'Se descuenta de lo que hay.',
  },
  {
    key: 'count',
    slug: 'conteo',
    label: 'Conté el local',
    column: 'Cuántas hay',
    help: 'Reemplaza lo que figura. No cuentes lo que ya está reservado sin entregar.',
  },
]

export type StockFilter = 'all' | 'out_of_stock' | 'low_stock' | 'uncounted'

export const STOCK_FILTERS: { key: StockFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'out_of_stock', label: 'No hay' },
  { key: 'low_stock', label: 'Queda poco' },
  { key: 'uncounted', label: 'Sin contar' },
]

export const getStockFilter = (value: string | null): StockFilter =>
  STOCK_FILTERS.find(({ key }) => key === value)?.key ?? 'all'

export function matchesStockFilter(product: ProductType, filter: StockFilter, threshold: number) {
  switch (filter) {
    case 'out_of_stock':
      return isSoldOut(product)
    case 'low_stock':
      return needsRestock(product, threshold)
    case 'uncounted':
      return product.stock == null
    default:
      return true
  }
}

/** Lo escrito para un producto. */
export interface Quantity {
  text: string
  /** El stock que se veía al escribirla: si después entra una reserva, la base la descuenta. */
  seen: number | null
}

/** Lo que recibe save_stock_load. Un 0 solo dice algo al contar. */
export const getLoadItems = (quantities: Record<string, Quantity>, task: StockTask) =>
  Object.entries(quantities)
    .filter(([, { text }]) => text !== '' && (task === 'count' || Number(text) > 0))
    .map(([id, { text, seen }]) => ({ id, quantity: Number(text), seen }))

export interface StockMovement {
  id: string
  delta: number
  stock: number | null
  reason: string
  created_at: string
  products: { name: string; description: string | null } | null
  orders: { id: string; order_number: number } | null
}

const REASONS: Record<string, string> = {
  order: 'Reserva',
  cancellation: 'Se canceló la reserva',
  reopening: 'Volvió la reserva',
  counter_sale: 'Vendido en mostrador',
  restock: 'Llegó mercadería',
  count: 'Conteo',
  undo: 'Se deshizo una carga',
}

export const getReasonLabel = ({ reason, stock }: Pick<StockMovement, 'reason' | 'stock'>) =>
  REASONS[reason] ?? (stock === null ? 'Se dejó de llevar la cuenta' : 'Corrección')
