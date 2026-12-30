import { getStatusLabel } from '@jaby/shared'
import type { OrderStatusType, OrderTrackingType } from '@jaby/shared'
import { canStartPayment } from './onlinePayment'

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
  /** Se abre Mercado Pago una sola vez, al llegar. */
  openPayment?: boolean
  /** Volvió de Mercado Pago con el pago aprobado. Es solo un texto: el estado sale de la base. */
  returnedPaid?: boolean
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
    // Sin fecha: get_order_tracking no la devuelve
    ...(order.payment_method === 'mercadopago'
      ? [
          {
            status: 'pending' as const,
            label: 'Pagada',
            at: null,
            isDone: order.payment_status === 'approved' || order.payment_status === 'refunded',
          },
        ]
      : []),
    ...(['confirmed', 'in_progress', 'completed'] as const).map((status) => ({
      status,
      label: getStatusLabel(status, order.modality),
      at: order[`${status}_at`],
      isDone: false,
    })),
  ]

  if (order.status === 'cancelled') {
    return [
      ...steps
        .filter((step) => step.at || step.isDone)
        .map(({ label, at }) => ({ label, at, isDone: true })),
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

/** Lo que se ve en la cuadra. */
export type TrackingScene = 'recibida' | 'preparando' | 'camino' | 'lista' | 'entregada'

/** null sin escena: esperando el pago todavía no le llegó al local, y una cancelada no sigue. */
export function getTrackingScene({
  status,
  modality,
}: Pick<OrderTrackingType, 'status' | 'modality'>): TrackingScene | null {
  switch (status) {
    case 'pending':
      return 'recibida'
    case 'confirmed':
      return 'preparando'
    case 'in_progress':
      return modality === 'delivery' ? 'camino' : 'lista'
    case 'completed':
      return 'entregada'
    default:
      return null
  }
}

/** Lo que conviene hacer ahora: es el botón principal. */
export type TrackingAction = 'pay' | 'send' | 'write' | 'directions' | 'repeat'

/** `now`: cuándo se consultó la reserva. */
export function getTrackingAction(
  order: OrderTrackingType,
  now: number,
  returnedPaid = false
): TrackingAction {
  switch (order.status) {
    case 'pending_payment':
      return canStartPayment(order, now) && !returnedPaid ? 'pay' : 'write'
    case 'pending':
      // Quien paga online no tiene que mandar la reserva: el local la recibe con el pago
      return order.payment_method === 'on_site' ? 'send' : 'write'
    case 'in_progress':
      return order.modality === 'pickup' ? 'directions' : 'write'
    case 'completed':
      return 'repeat'
    case 'cancelled':
      // No llegó a pagarse: se puede hacer de nuevo. Con un pago de por medio, primero el local
      return order.payment_status === 'pending' || order.payment_status === 'rejected'
        ? 'repeat'
        : 'write'
    default:
      return 'write'
  }
}

/** El aviso de la portada y el catálogo. null si ya no hay nada que seguir. */
export function getInProgressText(
  order: Pick<OrderTrackingType, 'status' | 'modality' | 'payment_expires_at'>,
  now: number
): string | null {
  switch (order.status) {
    case 'pending_payment':
      return canStartPayment(order, now) ? 'espera el pago' : null
    case 'pending':
      return 'fue recibida'
    case 'confirmed':
      return 'está confirmada'
    case 'in_progress':
      return order.modality === 'delivery' ? 'está en camino' : 'está lista para retirar'
    default:
      return null
  }
}

/** Una reserva que el local nunca cerró no se avisa para siempre. */
const NOTICE_MAX_AGE_MS = 3 * 24 * 60 * 60_000

export function isRecentOrder(confirmedAt: string, now: number): boolean {
  return now - Date.parse(confirmedAt) < NOTICE_MAX_AGE_MS
}

/** Dónde se retira y si el local está abierto ahora. */
export interface PickupPlace {
  address: string
  isOpen: boolean
  /** "a las 23 hs". Null = no cierra o no está abierto. */
  closesAt: string | null
  /** "mañana a las 9 hs". Null = no se sabe. */
  reopensAt: string | null
}

function getPickupText({ address, isOpen, closesAt, reopensAt }: PickupPlace): string {
  const place = address ? `Pasá a buscarla por ${address}` : 'Ya podés pasar a buscarla'
  if (isOpen) return closesAt ? `${place}: cierra ${closesAt}.` : `${place}.`
  const where = address ? `Te espera en ${address}. ` : ''
  return reopensAt
    ? `${where}Ahora está cerrado: abre ${reopensAt}.`
    : `${where}Ahora está cerrado: escribile al local antes de ir.`
}

interface Headline {
  title: string
  text: string
}

function formatHour(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function getAwaitingPaymentHeadline(
  order: OrderTrackingType,
  now: number,
  returnedPaid: boolean
): Headline {
  if (returnedPaid) {
    return {
      title: 'Estamos confirmando tu pago',
      text: 'Puede tardar unos segundos y se actualiza solo. No hace falta que pagues de nuevo.',
    }
  }
  if (!order.payment_expires_at || !canStartPayment(order, now)) {
    return {
      title: 'Se terminó el tiempo para pagar',
      text: 'Si ya pagaste, esperá unos minutos: se actualiza solo. Si no, la reserva se cancela y podés hacerla de nuevo.',
    }
  }
  const limit = formatHour(order.payment_expires_at)
  return order.payment_status === 'rejected'
    ? {
        title: 'El pago no se aprobó',
        text: `Podés probar de nuevo, o con otro medio, hasta las ${limit}.`,
      }
    : {
        title: 'Tu reserva espera el pago',
        text: `Tenés hasta las ${limit} para pagarla con Mercado Pago. Si no, se cancela sola.`,
      }
}

function getCancelledHeadline(order: OrderTrackingType): Headline {
  const title = 'Reserva cancelada'
  switch (order.payment_status) {
    case 'pending':
    case 'rejected':
      return {
        title,
        text: 'No llegó a pagarse. Podés hacerla de nuevo desde el catálogo. Si pagaste, escribile al local.',
      }
    case 'approved':
      return { title, text: 'La habías pagado: escribile al local por la devolución.' }
    case 'in_review':
      return {
        title,
        text: 'Tu pago llegó cuando ya estaba cancelada. Escribile al local para resolverlo.',
      }
    case 'refunded':
      return { title, text: 'El pago se devolvió por Mercado Pago.' }
    default:
      return { title, text: 'Si tenés alguna duda, escribile al local.' }
  }
}

/** `now`: cuándo se consultó la reserva. */
export function getTrackingHeadline(
  order: OrderTrackingType,
  now: number,
  returnedPaid = false,
  pickup?: PickupPlace
): Headline {
  const isDelivery = order.modality === 'delivery'
  const isPaid = order.payment_status === 'approved'
  switch (order.status) {
    case 'pending_payment':
      return getAwaitingPaymentHeadline(order, now, returnedPaid)
    case 'pending':
      if (isPaid) {
        return {
          title: '¡Recibimos tu pago!',
          text: 'Tu reserva ya le llegó al local, que te la confirma por WhatsApp.',
        }
      }
      if (order.payment_status === 'refunded') {
        return {
          title: 'Se devolvió tu pago',
          text: 'Escribile al local para seguir con la reserva.',
        }
      }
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
        ? {
            title: 'Tu reserva está en camino',
            text: isPaid ? 'Ya está paga.' : 'Pagás al recibirla.',
          }
        : {
            title: 'Tu reserva está lista',
            text: `${pickup ? getPickupText(pickup) : 'Ya podés pasar a buscarla.'} ${isPaid ? 'Ya está paga.' : 'Pagás al retirarla.'}`,
          }
    case 'completed':
      return {
        title: isDelivery ? 'Reserva entregada' : 'Reserva retirada',
        text: '¡Gracias por elegirnos!',
      }
    case 'cancelled':
      return getCancelledHeadline(order)
  }
}

/** Cómo está el pago online. null si se paga al retirar o al recibir. */
export function getPaymentLabel(order: OrderTrackingType, returnedPaid = false): string | null {
  switch (order.payment_status) {
    case 'not_applicable':
      return null
    case 'pending':
    case 'rejected':
      return returnedPaid && order.status === 'pending_payment'
        ? 'Confirmando'
        : 'Online, sin pagar'
    case 'approved':
      return 'Pagada online'
    case 'in_review':
      return 'A resolver con el local'
    case 'refunded':
      return 'Devuelto'
  }
}
