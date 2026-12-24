import { getStatusLabel } from '@jaby/shared'
import type { OrderModalityType, OrderStatusType, OrderTrackingType } from '@jaby/shared'

export interface TrackingStep {
  label: string
  /** Fecha en que se cumplió; null si todavía no pasó. */
  at: string | null
  isDone: boolean
}

/** Lo que el checkout le pasa a la página de seguimiento, solo en esa pestaña. */
export interface TrackingState {
  /** WhatsApp con los datos de quien reservó. */
  whatsappUrl?: string
  /** Se abre una sola vez, al llegar. */
  openWhatsApp?: boolean
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function isUuid(value: string | null | undefined): value is string {
  return !!value && UUID.test(value)
}

export function getTrackingPath(orderId: string, token: string): string {
  return `/pedido/${orderId}?t=${token}`
}

/** Mientras siga abierta, la página se vuelve a consultar sola. */
export function isOpenStatus(status: OrderStatusType): boolean {
  return status !== 'completed' && status !== 'cancelled'
}

/** Los pasos de la reserva. Una cancelada muestra hasta dónde llegó. */
export function getTrackingSteps(order: OrderTrackingType): TrackingStep[] {
  const steps: Array<TrackingStep & { status: OrderStatusType }> = [
    { status: 'pending', label: 'Recibida', at: order.created_at, isDone: true },
    ...(['confirmed', 'in_progress', 'completed'] as const).map((status) => ({
      status,
      label: getStatusLabel(status, order.modality),
      at: order[`${status}_at`],
      isDone: false,
    })),
  ]

  if (order.status === 'cancelled') {
    return [
      ...steps.filter((step) => step.at).map(({ label, at }) => ({ label, at, isDone: true })),
      { label: getStatusLabel('cancelled'), at: order.cancelled_at, isDone: true },
    ]
  }

  // Por el estado y no por la fecha: las reservas viejas no tienen todas las fechas
  const current = steps.findIndex((step) => step.status === order.status)
  return steps.map(({ label, at, isDone }, index) => ({
    label,
    at,
    isDone: isDone || index <= current,
  }))
}

export function getTrackingHeadline(
  status: OrderStatusType,
  modality: OrderModalityType
): { title: string; text: string } {
  const isDelivery = modality === 'delivery'
  switch (status) {
    case 'pending_payment':
      return { title: 'Tu reserva espera el pago', text: '' }
    case 'pending':
      return {
        title: '¡Recibimos tu reserva!',
        text: 'El local te la confirma por WhatsApp. Si no llegaste a mandarle el mensaje, hacelo desde acá.',
      }
    case 'confirmed':
      return {
        title: 'Tu reserva está confirmada',
        text: isDelivery
          ? 'La estamos preparando. Te avisamos cuando salga.'
          : 'La estamos preparando. Te avisamos cuando esté lista para retirar.',
      }
    case 'in_progress':
      return isDelivery
        ? { title: 'Tu reserva está en camino', text: 'Pagás al recibirla.' }
        : { title: 'Tu reserva está lista', text: 'Ya podés pasar a buscarla. Pagás al retirarla.' }
    case 'completed':
      return {
        title: isDelivery ? 'Reserva entregada' : 'Reserva retirada',
        text: '¡Gracias por elegirnos!',
      }
    case 'cancelled':
      return {
        title: 'Reserva cancelada',
        text: 'Si tenés alguna duda, escribile al local.',
      }
  }
}
