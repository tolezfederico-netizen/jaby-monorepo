import { formatPrice } from '@jaby/shared'
import type { OrderStatusType, PaymentMethodType, PaymentStatusType } from '@jaby/shared'

/** Lo que el panel muestra del pago online de una reserva. */

interface PaymentOrder {
  status: OrderStatusType
  payment_method?: PaymentMethodType
  payment_status?: PaymentStatusType
  total: number
  paid_amount?: number | null
}

/** Por qué hay que mirar un pago (vista payments_to_review). */
export const REVIEW_LABELS = {
  late: 'Pagó tarde',
  cancelled: 'Cancelada con pago',
  extra: 'Pagó dos veces',
  amount_mismatch: 'Pagó otro monto',
} as const

export interface PaymentBadge {
  label: string
  tone: 'ok' | 'warning' | 'muted'
}

/** Etiqueta de pago, o null si no suma nada: se paga en mano o todavía se está esperando. */
export function getPaymentBadge(order: PaymentOrder): PaymentBadge | null {
  if (order.payment_method !== 'mercadopago') return null
  switch (order.payment_status) {
    case 'approved':
      return { label: 'Pagada online', tone: 'ok' }
    case 'in_review':
      return { label: 'Pago para revisar', tone: 'warning' }
    case 'refunded':
      return { label: 'Pago devuelto', tone: 'muted' }
    case 'rejected':
      return { label: 'Pago rechazado', tone: 'muted' }
    default:
      // En pending_payment ya lo dice el estado
      return order.status === 'pending_payment' ? null : { label: 'Sin pagar', tone: 'muted' }
  }
}

/**
 * Si al entregar hay que cobrar o ya está paga. Null si está cerrada, si espera el pago o si el pago
 * online quedó en algo que hay que mirar: ahí lo dice la etiqueta.
 */
export function getCharge(order: PaymentOrder): 'collect' | 'paid' | null {
  if (!['pending', 'confirmed', 'in_progress'].includes(order.status)) return null
  if (order.payment_method !== 'mercadopago') return 'collect'
  return order.payment_status === 'approved' ? 'paid' : null
}

/** Aviso al confirmar o avanzar una reserva cuyo pago online se devolvió: ya no está paga. */
export function getRefundedWarning(order: PaymentOrder): string {
  return order.payment_method === 'mercadopago' && order.payment_status === 'refunded'
    ? 'El pago online se devolvió: esta reserva no está paga. Si la vas a entregar igual, arreglá antes el cobro con el cliente.'
    : ''
}

/** Aviso que se suma al confirmar una cancelación si hay plata cobrada. */
export function getCancelPaymentWarning(order: PaymentOrder, hasReview: boolean): string {
  if (order.payment_method !== 'mercadopago') return ''
  if (order.payment_status !== 'approved' && !hasReview) return ''
  const amount = order.paid_amount ? ` de ${formatPrice(order.paid_amount)}` : ''
  return `Tiene un pago online${amount}: cancelar no devuelve la plata, tenés que hacer el reembolso desde Mercado Pago.`
}
