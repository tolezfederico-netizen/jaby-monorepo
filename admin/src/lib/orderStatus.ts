import type { OrderModalityType, OrderStatusType } from '@jaby/shared'

/** Estados con pestaña y contador propios en Reservas. */
export const TAB_STATUSES = ['pending', 'confirmed', 'in_progress', 'completed'] as const
export type TabStatus = (typeof TAB_STATUSES)[number]

const LABELS: Record<OrderStatusType, string> = {
  pending_payment: 'Esperando pago',
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  in_progress: 'En curso',
  completed: 'Completada',
  cancelled: 'Cancelada',
}

const LABELS_BY_MODALITY: Record<OrderModalityType, Partial<Record<OrderStatusType, string>>> = {
  pickup: { in_progress: 'Lista para retirar', completed: 'Retirada' },
  delivery: { in_progress: 'En camino', completed: 'Entregada' },
}

/** Sin modalidad devuelve el nombre general, para lo que junta retiros y deliverys. */
export function getStatusLabel(status: OrderStatusType, modality?: OrderModalityType): string {
  return (modality && LABELS_BY_MODALITY[modality][status]) ?? LABELS[status]
}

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
      return { status: 'confirmed', label: 'Confirmar reserva' }
    case 'confirmed':
      return {
        status: 'in_progress',
        label: isDelivery ? 'Marcar en camino' : 'Marcar lista para retirar',
      }
    case 'in_progress':
      return { status: 'completed', label: isDelivery ? 'Marcar entregada' : 'Marcar retirada' }
    default:
      return null
  }
}

/** Se cancela lo que sigue abierto; completed y cancelled son finales. */
export function canCancel(status: OrderStatusType): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'in_progress'
}

/** Solo se elimina lo terminado: una reserva abierta primero se cancela. */
export function canDelete(status: OrderStatusType): boolean {
  return status === 'completed' || status === 'cancelled'
}
