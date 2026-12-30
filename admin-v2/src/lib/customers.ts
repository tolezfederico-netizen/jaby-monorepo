import { getOrderAmounts, normalizePhone, type OrderStatusType } from '@jaby/shared'
import { toNamePattern } from './orderSearch'

/** Filtro para buscar clientes: con letras, por nombre; si no, por teléfono. Null = todos. */
export function getCustomerSearchFilter(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (/\p{L}/u.test(text)) return `name.imatch."${toNamePattern(text)}"`
  const digits = text.replace(/\D/g, '')
  return digits ? `phone.like."%${normalizePhone(text) ?? digits.replace(/^0+/, '')}%"` : null
}

interface CustomerOrder {
  status: OrderStatusType
  total: number
  delivery_cost?: number | null
  payment_status?: string
}

/** Lo que hizo un cliente. Lo vendido cuenta igual que en Reportes: sin envíos ni pagos devueltos. */
export function getCustomerSummary<T extends CustomerOrder>(orders: T[]) {
  const sold = orders.filter(
    (order) => order.status === 'completed' && order.payment_status !== 'refunded'
  )
  return {
    completed: sold.length,
    sold: sold.reduce((sum, order) => sum + getOrderAmounts(order).subtotal, 0),
    cancelled: orders.filter(({ status }) => status === 'cancelled').length,
    /** Con alguna sin cerrar, la base no deja borrar sus datos. */
    open: orders.filter(({ status }) => status !== 'completed' && status !== 'cancelled'),
  }
}
