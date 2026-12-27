// Textos del aviso. Van sin nombre, teléfono, domicilio ni notas: se ven con la pantalla bloqueada.
// Los prueba pruebas-sql/aviso-reserva.test.ts.

/** Lo que recibe el service worker del admin (tarea 3.2). */
export interface Notice {
  title: string
  body: string
  /** Ruta del admin que se abre al tocarlo. */
  url: string
}

export interface NewOrder {
  order_number: number
  /** Ya incluye el envío. */
  total: number
  modality: string
  /** Unidades, no renglones. */
  units: number
  /** Ya la pagó online. */
  paid: boolean
}

const PENDING_ORDERS_URL = '/orders?status=pending'

function formatAmount(amount: number): string {
  const digits = Math.round(amount).toString()
  return `$${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

function describeOrder(order: NewOrder): string {
  return [
    `#${String(order.order_number).padStart(4, '0')}`,
    order.units === 1 ? '1 producto' : `${order.units} productos`,
    order.modality === 'delivery' ? 'Delivery' : 'Retiro',
    ...(order.paid ? ['Ya pagada'] : []),
  ].join(' · ')
}

/** Varias reservas juntas van en un solo aviso. */
export function buildNotice(orders: NewOrder[]): Notice {
  if (orders.length === 1) {
    return {
      title: `Reserva nueva · ${formatAmount(orders[0].total)}`,
      body: describeOrder(orders[0]),
      url: PENDING_ORDERS_URL,
    }
  }
  const total = orders.reduce((sum, order) => sum + order.total, 0)
  return {
    title: `${orders.length} reservas nuevas`,
    body: `Suman ${formatAmount(total)}`,
    url: PENDING_ORDERS_URL,
  }
}

/** Renglones del email: uno por reserva. */
export function buildEmailLines(orders: NewOrder[]): string[] {
  return [
    ...orders.map((order) => `${formatAmount(order.total)} · ${describeOrder(order)}`),
    'Entrá al panel para ver el detalle y responder.',
  ]
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
