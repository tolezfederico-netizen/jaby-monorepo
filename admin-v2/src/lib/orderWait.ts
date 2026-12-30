import type { OrderModalityType, OrderStatusType, PaymentMethodType } from '@jaby/shared'

/** Desde cuándo espera una reserva y si ya esperó de más. */

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const UNANSWERED_AFTER = 15 * MINUTE
const PICKUP_LATE_AFTER = 120 * MINUTE
const DELIVERY_LATE_AFTER = 90 * MINUTE
const ABANDONED_AFTER = 30 * DAY

export interface WaitingOrder {
  status: OrderStatusType
  modality: OrderModalityType
  payment_method?: PaymentMethodType
  created_at?: string | null
  paid_at?: string | null
  confirmed_at?: string | null
  in_progress_at?: string | null
  completed_at?: string | null
  cancelled_at?: string | null
}

/** Cuándo llegó al estado en que está. Las reservas viejas pueden no tener la fecha del paso. */
export function getStatusDate(order: WaitingOrder): string | null {
  const created = order.created_at ?? null
  switch (order.status) {
    case 'pending':
      // Con pago online, al local le llega recién cuando se acredita
      return (order.payment_method === 'mercadopago' ? order.paid_at : null) ?? created
    case 'confirmed':
      return order.confirmed_at ?? created
    case 'in_progress':
      return order.in_progress_at ?? order.confirmed_at ?? created
    case 'completed':
      return order.completed_at ?? created
    case 'cancelled':
      return order.cancelled_at ?? created
    default:
      return created
  }
}

const getAge = (order: WaitingOrder, now: number) =>
  now - new Date(getStatusDate(order) ?? 0).getTime()

/** Qué demora hay que mirar, o null si va bien. */
export function getDelay(order: WaitingOrder, now: number): string | null {
  const age = getAge(order, now)
  if (order.status === 'pending') return age >= UNANSWERED_AFTER ? 'Sin contestar' : null
  if (order.status !== 'in_progress') return null
  return order.modality === 'pickup'
    ? age >= PICKUP_LATE_AFTER
      ? 'Sin retirar'
      : null
    : age >= DELIVERY_LATE_AFTER
      ? '¿Se entregó?'
      : null
}

/** Hace más de un mes que está igual: ya no es algo para atender, es algo para cerrar. */
export const isAbandoned = (order: WaitingOrder, now: number) =>
  getAge(order, now) >= ABANDONED_AFTER

/** Primero la que más espera. */
export const byLongestWait = (a: WaitingOrder, b: WaitingOrder) => getAge(b, 0) - getAge(a, 0)
