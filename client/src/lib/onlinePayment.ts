import type { OrderModalityType, OrderTrackingType } from '@jaby/shared'
import type { CartItem } from '../context/cartReducer'
import { isLastOrderSnapshot, type LastOrderSnapshot } from './orderStorage'

/** Pago online desde la tienda. Reglas en docs/PAGO-ONLINE.md. */

export const PENDING_PAYMENT_STORAGE_KEY = 'antojos-express-pending-payment'

/** Reserva que espera el pago. Pasa a ser "tu última reserva" recién cuando se acredita. */
export type PendingPayment = LastOrderSnapshot & { order_id: string; public_token: string }

/** El mismo mínimo que mp-create-preference: con menos tiempo no se llega a pagar. */
const MIN_TIME_LEFT_MS = 2 * 60_000

interface PaymentConfig {
  mercadopago_enabled: boolean
  mercadopago_delivery_enabled: boolean
  show_prices: boolean
}

/** Las mismas condiciones que create_order: con los precios ocultos no se cobra lo que no se vio. */
export function isOnlinePaymentAvailable(
  config: PaymentConfig | null | undefined,
  modality: OrderModalityType
): boolean {
  if (!config?.mercadopago_enabled || !config.show_prices) return false
  return modality === 'pickup' || config.mercadopago_delivery_enabled
}

/** Si todavía se puede abrir el pago de la reserva. */
export function canStartPayment(
  order: Pick<OrderTrackingType, 'status' | 'payment_expires_at'>,
  now: number
): boolean {
  return (
    order.status === 'pending_payment' &&
    !!order.payment_expires_at &&
    Date.parse(order.payment_expires_at) - now >= MIN_TIME_LEFT_MS
  )
}

/** Qué pasó con la reserva que esperaba el pago. `order` es null si ya no existe. */
export function getPaymentOutcome(
  order: Pick<OrderTrackingType, 'status' | 'payment_status'> | null
): 'waiting' | 'paid' | 'unpaid' {
  if (order?.payment_status === 'approved') return 'paid'
  return order?.status === 'pending_payment' ? 'waiting' : 'unpaid'
}

/** Si el carrito sigue siendo lo que se reservó: quien lo cambió mientras pagaba no lo pierde. */
export function isSameCart(cart: CartItem[], reserved: LastOrderSnapshot['items']): boolean {
  const quantities = new Map(reserved.map((item) => [item.product_id, item.quantity]))
  return (
    cart.length === quantities.size &&
    cart.every(({ product, quantity }) => quantities.get(product.id) === quantity)
  )
}

/** Solo se sale de la tienda hacia Mercado Pago. */
export function isPaymentUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const { protocol, hostname } = new URL(value)
    return protocol === 'https:' && /^([a-z0-9-]+\.)*mercadopago\.com(\.[a-z]{2})?$/.test(hostname)
  } catch {
    return false
  }
}

function readPendingPayment(): PendingPayment | null {
  try {
    const stored = window.localStorage.getItem(PENDING_PAYMENT_STORAGE_KEY)
    if (!stored) return null

    const parsed: unknown = JSON.parse(stored)
    return isLastOrderSnapshot(parsed) && parsed.order_id && parsed.public_token
      ? (parsed as PendingPayment)
      : null
  } catch {
    return null
  }
}

// Cada pestaña guarda la suya y la resuelve sola: así también se vacía el carrito de la que quedó
// abierta si el pago se terminó en otra.
let pendingPayment = readPendingPayment()
const listeners = new Set<() => void>()

export function getPendingPayment(): PendingPayment | null {
  return pendingPayment
}

export function subscribeToPendingPayment(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Con null, deja de esperar el pago. */
export function setPendingPayment(payment: PendingPayment | null): void {
  pendingPayment = payment
  try {
    if (payment) {
      window.localStorage.setItem(PENDING_PAYMENT_STORAGE_KEY, JSON.stringify(payment))
    } else {
      window.localStorage.removeItem(PENDING_PAYMENT_STORAGE_KEY)
    }
  } catch {
    // Sin localStorage se puede pagar igual: el enlace de la reserva vuelve con el pago
  }
  listeners.forEach((listener) => listener())
}
