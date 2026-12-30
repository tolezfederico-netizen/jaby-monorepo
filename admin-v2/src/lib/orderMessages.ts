import { toWhatsAppNumber } from '@jaby/shared'
import type {
  OrderModalityType,
  OrderStatusType,
  PaymentMethodType,
  PaymentStatusType,
} from '@jaby/shared'

/** Textos de WhatsApp que el panel le manda al cliente. */

interface MessageOrder {
  customer_name: string
  order_number: number
  modality: OrderModalityType
  payment_method?: PaymentMethodType
  payment_status?: PaymentStatusType
}

/**
 * La frase sobre el pago: `onSite` si paga en mano. Con pago online no se le pide
 * plata a nadie, y solo se le dice que está paga si el pago sigue acreditado.
 */
function paymentSentence(order: MessageOrder, onSite: string): string {
  if (order.payment_method !== 'mercadopago') return onSite && ` ${onSite}`
  return order.payment_status === 'approved' ? ' Ya está paga.' : ''
}

/** Por qué se cancela: solo completa el mensaje, no se guarda. */
export type CancelReason = 'stock' | 'customer' | 'delivery' | 'not_picked_up' | 'other'

const REASON_TEXT: Record<CancelReason, string> = {
  stock: ' porque nos quedamos sin stock',
  customer: ' como nos pediste',
  delivery: ' porque hoy no llegamos con el delivery',
  not_picked_up: ' porque no pasaste a retirarla',
  other: '',
}

/** Los motivos que tienen sentido para esta reserva. */
export function getCancelReasons(order: {
  status: OrderStatusType
  modality: OrderModalityType
}): { reason: CancelReason; label: string }[] {
  const isDelivery = order.modality === 'delivery'
  return [
    { reason: 'stock', label: 'No hay stock' },
    { reason: 'customer', label: 'Lo pidió el cliente' },
    ...(isDelivery ? [{ reason: 'delivery', label: 'No llegamos con el delivery' } as const] : []),
    ...(!isDelivery && order.status === 'in_progress'
      ? [{ reason: 'not_picked_up', label: 'No pasó a retirar' } as const]
      : []),
    { reason: 'other', label: 'Otro' },
  ]
}

/** Aviso del paso a `status`, o null si ese paso no se avisa. */
export function getOrderMessage(
  status: OrderStatusType,
  order: MessageOrder,
  reason: CancelReason = 'other'
): string | null {
  const hello = `¡Hola ${order.customer_name}!`
  const isDelivery = order.modality === 'delivery'
  switch (status) {
    case 'confirmed':
      return isDelivery
        ? `${hello} Tu reserva fue *confirmada* y ya la estamos preparando.${paymentSentence(order, 'Pagás al recibirla.')} ¡Gracias por elegirnos!`
        : `${hello} Tu reserva fue *confirmada* y ya la estamos preparando.${paymentSentence(order, '')} Te avisamos cuando esté lista para que pases a buscarla${order.payment_method === 'mercadopago' ? '' : ' y pagarla en el local'}.`
    case 'in_progress':
      return isDelivery
        ? `${hello} Tu reserva está *en camino*. Te avisamos cuando esté por llegar.`
        : `${hello} Tu reserva está *lista para retirar*.${paymentSentence(order, 'Pagás al retirarla.')} ¡Te esperamos!`
    case 'cancelled':
      return `Hola ${order.customer_name}, tu reserva #${String(order.order_number).padStart(4, '0')} quedó *cancelada*${REASON_TEXT[reason]}. Si tenés alguna duda, respondé este mensaje.`
    default:
      return null
  }
}

function getMessageUrl(phone: string, text: string): string {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text)}`
}

/** Link de WhatsApp con el aviso, o null si no hay aviso o teléfono. */
export function getOrderMessageUrl(
  status: OrderStatusType,
  order: MessageOrder & { customer_phone?: string | null },
  reason?: CancelReason
): string | null {
  const text = getOrderMessage(status, order, reason)
  if (!text || !order.customer_phone) return null
  return getMessageUrl(order.customer_phone, text)
}

export interface ReminderOrder extends MessageOrder {
  status: OrderStatusType
  customer_phone?: string | null
}

/** Link con el recordatorio de un retiro listo; null en cualquier otra reserva o sin teléfono. */
export function getPickupReminderUrl(order: ReminderOrder): string | null {
  if (order.status !== 'in_progress' || order.modality !== 'pickup') return null
  if (!order.customer_phone) return null
  return getMessageUrl(
    order.customer_phone,
    `¡Hola ${order.customer_name}! Te recordamos que tu reserva #${String(order.order_number).padStart(4, '0')} está *lista para retirar*.${paymentSentence(order, 'Pagás al retirarla.')} Si ya no la querés, avisanos por acá. ¡Te esperamos!`
  )
}

/** Respuesta a un pedido de arrepentimiento; null si ya no tiene teléfono. */
export function getWithdrawalMessageUrl(request: {
  code: string
  customer_name: string
  customer_phone?: string | null
}): string | null {
  if (!request.customer_phone) return null
  return getMessageUrl(
    request.customer_phone,
    `¡Hola ${request.customer_name}! Recibimos tu solicitud de arrepentimiento *${request.code}*. Respondé este mensaje y coordinamos la devolución.`
  )
}
