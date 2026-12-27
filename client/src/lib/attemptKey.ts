import type { OrderCreateType } from '@jaby/shared'

/**
 * Clave de cada intento de reserva. Si la respuesta se pierde y la persona vuelve a confirmar lo mismo,
 * se manda la misma clave y la base devuelve la reserva que ya creó. Si cambia lo que se reserva, la
 * clave es nueva.
 */
export interface OrderAttempt {
  signature: string
  key: string
}

// crypto.randomUUID no existe en navegadores viejos ni en páginas sin https
function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

// Solo lo que elige la persona. Los precios quedan afuera: se actualizan solos, y si uno cambiara justo
// antes del reintento saldría una reserva repetida. El consentimiento tampoco es parte de la reserva.
function getSignature(order: OrderCreateType): string {
  return JSON.stringify([
    order.modality,
    order.payment_method ?? 'on_site',
    order.customer_name,
    order.customer_phone,
    order.customer_address ?? '',
    order.notes ?? '',
    order.items.map((item) => [item.product_id, item.quantity]),
  ])
}

export function getAttempt(previous: OrderAttempt | null, order: OrderCreateType): OrderAttempt {
  const signature = getSignature(order)
  return previous?.signature === signature ? previous : { signature, key: newKey() }
}
