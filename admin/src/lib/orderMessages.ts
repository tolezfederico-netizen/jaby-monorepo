import { toWhatsAppNumber } from '@jaby/shared'
import type { OrderModalityType, OrderStatusType } from '@jaby/shared'

/** Textos de WhatsApp que el panel le manda al cliente. */

interface MessageOrder {
  customer_name: string
  order_number: number
  modality: OrderModalityType
}

/** Aviso del paso a `status`, o null si ese paso no se avisa. */
export function getOrderMessage(status: OrderStatusType, order: MessageOrder): string | null {
  const hello = `¡Hola ${order.customer_name}!`
  const isDelivery = order.modality === 'delivery'
  switch (status) {
    case 'confirmed':
      return isDelivery
        ? `${hello} Tu reserva fue *confirmada* y ya la estamos preparando. Pagás al recibirla. ¡Gracias por elegirnos!`
        : `${hello} Tu reserva fue *confirmada* y ya la estamos preparando. Te avisamos cuando esté lista para que pases a buscarla y pagarla en el local.`
    case 'in_progress':
      return isDelivery
        ? `${hello} Tu reserva está *en camino*. Te avisamos cuando esté por llegar.`
        : `${hello} Tu reserva está *lista para retirar*. Pagás al retirarla. ¡Te esperamos!`
    case 'cancelled':
      return `Hola ${order.customer_name}, tu reserva #${String(order.order_number).padStart(4, '0')} quedó *cancelada*. Si tenés alguna duda, respondé este mensaje.`
    default:
      return null
  }
}

/** Link de WhatsApp con el aviso, o null si no hay aviso o teléfono. */
export function getOrderMessageUrl(
  status: OrderStatusType,
  order: MessageOrder & { customer_phone?: string | null }
): string | null {
  const text = getOrderMessage(status, order)
  if (!text || !order.customer_phone) return null
  return `https://wa.me/${toWhatsAppNumber(order.customer_phone)}?text=${encodeURIComponent(text)}`
}
