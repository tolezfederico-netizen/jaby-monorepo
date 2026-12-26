// Arma lo que se le manda a Mercado Pago para abrir el pago de una reserva. Va sin nombre, teléfono,
// domicilio ni notas. Lo prueba pruebas-sql/mercadopago.test.ts. Reglas en docs/PAGO-ONLINE.md.

export interface PayableOrder {
  id: string
  public_token: string
  modality: string
  /** Ya incluye el envío. */
  total: number
  delivery_cost: number | null
  created_at: string
  payment_expires_at: string
}

export interface PayableItem {
  id: string
  product_name: string
  quantity: number
  unit_price: number
}

interface PreferenceItem {
  id: string
  title: string
  quantity: number
  unit_price: number
  currency_id: 'ARS'
}

const MAX_TITLE_LENGTH = 256

/** Pesos a centavos enteros, para sumar sin error de redondeo. null si no es un importe válido. */
function toCents(amount: number): number | null {
  const scaled = amount * 100
  const cents = Math.round(scaled)
  const isExact = Number.isSafeInteger(cents) && Math.abs(scaled - cents) < 1e-4
  return isExact && cents >= 0 ? cents : null
}

/** Mercado Pago pide la zona horaria con números, no con Z. */
function formatDate(date: string): string {
  return new Date(date).toISOString().replace('Z', '+00:00')
}

/**
 * Los renglones que se cobran: productos y envío. Lo que vale $0 no va, porque Mercado Pago no lo
 * acepta. Devuelve null si la suma no da exactamente el total de la reserva.
 */
export function buildItems(order: PayableOrder, items: PayableItem[]): PreferenceItem[] | null {
  const lines = items.map((item) => ({
    id: item.id,
    title: Array.from(item.product_name).slice(0, MAX_TITLE_LENGTH).join(''),
    quantity: item.quantity,
    cents: toCents(item.unit_price),
  }))
  if (order.modality === 'delivery') {
    lines.push({
      id: 'envio',
      title: 'Envío a domicilio',
      quantity: 1,
      cents: toCents(order.delivery_cost ?? 0),
    })
  }

  let sum = 0
  const result: PreferenceItem[] = []
  for (const { cents, ...line } of lines) {
    if (cents === null || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) return null
    if (cents === 0) continue
    sum += cents * line.quantity
    result.push({ ...line, unit_price: cents / 100, currency_id: 'ARS' })
  }
  return sum > 0 && sum === toCents(order.total) ? result : null
}

/** El cuerpo de POST /checkout/preferences, o null si la reserva no se puede cobrar exacta. */
export function buildPreference(
  order: PayableOrder,
  items: PayableItem[],
  urls: { site: string; notification: string }
): Record<string, unknown> | null {
  const preferenceItems = buildItems(order, items)
  if (!preferenceItems) return null

  const preference: Record<string, unknown> = {
    items: preferenceItems,
    external_reference: order.id,
    notification_url: urls.notification,
    expires: true,
    expiration_date_from: formatDate(order.created_at),
    expiration_date_to: formatDate(order.payment_expires_at),
    // Sin efectivo ni cajero: se acreditan después de los 15 minutos
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
    // Aprobado o rechazado, nunca pendiente
    binary_mode: true,
  }

  // Mercado Pago solo vuelve a una dirección https. Sin ella se paga igual, pero no hay regreso.
  if (urls.site.startsWith('https://')) {
    const site = urls.site.replace(/\/+$/, '')
    // La misma ruta que getTrackingPath, en client/src/lib/orderTracking.ts
    const orderUrl = `${site}/pedido/${order.id}?t=${order.public_token}`
    preference.back_urls = { success: orderUrl, pending: orderUrl, failure: orderUrl }
    preference.auto_return = 'approved'
  }
  return preference
}
