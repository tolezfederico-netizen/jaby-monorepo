import type { OrderModalityType, OrderStatusType } from '../types'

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
