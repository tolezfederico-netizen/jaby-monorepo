import type { OrderModalityType, OrderStatusType } from '@jaby/shared'

// Los nombres de los estados son los mismos que ve el cliente en el seguimiento
export { getStatusLabel } from '@jaby/shared'

/** Estados con pestaña y contador propios en Reservas. */
export const TAB_STATUSES = ['pending', 'confirmed', 'in_progress', 'completed'] as const
export type TabStatus = (typeof TAB_STATUSES)[number]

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

/**
 * Solo se elimina lo cancelado: una abierta primero se cancela, y una completada se archiva, porque
 * al eliminarla desaparecería de los reportes.
 */
export function canDelete(status: OrderStatusType): boolean {
  return status === 'cancelled'
}
