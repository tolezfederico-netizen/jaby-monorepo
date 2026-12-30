import type {
  OrderModalityType,
  OrderStatusType,
  PaymentMethodType,
  PaymentStatusType,
} from '@jaby/shared'

// Los nombres de los estados son los mismos que ve el cliente en el seguimiento
export { getStatusLabel } from '@jaby/shared'

/**
 * Paso siguiente de una reserva, o null si no tiene. La base valida lo mismo
 * (trigger orders_validate_status): si cambia uno, cambiar el otro.
 */
export function getNextStep(
  status: OrderStatusType,
  modality: OrderModalityType
): { status: OrderStatusType; label: string } | null {
  const isDelivery = modality === 'delivery'
  switch (status) {
    case 'pending':
      return { status: 'confirmed', label: 'Confirmar' }
    case 'confirmed':
      return {
        status: 'in_progress',
        label: isDelivery ? 'Sale en camino' : 'Está lista',
      }
    case 'in_progress':
      return { status: 'completed', label: isDelivery ? 'Se entregó' : 'Se retiró' }
    default:
      return null
  }
}

interface UndoOrder {
  status: OrderStatusType
  payment_method?: PaymentMethodType
  payment_status?: PaymentStatusType
  confirmed_at?: string | null
  in_progress_at?: string | null
  anonymized_at?: string | null
}

/**
 * A qué paso vuelve al deshacer, o null si no se puede. Decide la base (undo_order_status): si cambia
 * uno, cambiar el otro.
 */
export function getPreviousStatus(order: UndoOrder, hasReview: boolean): OrderStatusType | null {
  if (order.anonymized_at || order.payment_status === 'refunded' || hasReview) return null
  switch (order.status) {
    case 'confirmed':
      return 'pending'
    case 'in_progress':
      return 'confirmed'
    case 'completed':
      return 'in_progress'
    case 'cancelled':
      // Con pago online: o no se pagó, o la plata ya se está devolviendo
      if (order.payment_method === 'mercadopago') return null
      return order.in_progress_at ? 'in_progress' : order.confirmed_at ? 'confirmed' : 'pending'
    default:
      return null
  }
}

/** Se cancela lo que sigue abierto. */
export function canCancel(status: OrderStatusType): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'in_progress'
}

/**
 * Solo se elimina lo cancelado: una abierta primero se cancela, y una completada se archiva, porque
 * al eliminarla desaparecería de los reportes.
 */
export function canDelete(status: OrderStatusType): boolean {
  return status === 'cancelled'
}

/** Los pasos de punta a punta, para mostrar por dónde va. */
export const ORDER_STEPS = ['pending', 'confirmed', 'in_progress', 'completed'] as const
