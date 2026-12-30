import type { OrderStatusType } from '@jaby/shared'
import { getOrderMessageUrl } from '../lib/orderMessages'
import { getPreviousStatus, getStatusLabel } from '../lib/orderStatus'
import { useUndoOrderStatus, type OrderWithItemsType } from './useOrders'
import { usePaymentReviews } from './usePayments'
import { useToast } from './useToast'

/** Volver una reserva al paso anterior, y el aviso con "Deshacer" después de cambiarla. */
export function useOrderUndo() {
  const undoStatus = useUndoOrderStatus()
  const showToast = useToast()
  const { data: reviews = [] } = usePaymentReviews()

  /** A qué paso vuelve, o null si no se puede. */
  const getPrevious = (order: OrderWithItemsType) =>
    getPreviousStatus(
      order,
      reviews.some((review) => review.order_id === order.id)
    )

  /** `wasNotified`: si al cliente le pudo llegar el mensaje de ese paso. */
  const undo = async (order: OrderWithItemsType, wasNotified: boolean) => {
    let previous: OrderStatusType
    try {
      previous = await undoStatus.mutateAsync({ id: order.id, from: order.status })
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
      return
    }
    const text = `Reserva de ${order.customer_name}: volvió a “${getStatusLabel(previous, order.modality)}”.`
    if (wasNotified && getOrderMessageUrl(order.status, order)) {
      showToast(`${text} Si ya le avisaste por WhatsApp, contale que cambió.`, { isLong: true })
    } else {
      showToast(text)
    }
  }

  /** El aviso de que la reserva pasó a `status`. */
  const announce = (order: OrderWithItemsType, status: OrderStatusType, wasNotified: boolean) => {
    const changed = { ...order, status }
    showToast(
      `Reserva de ${order.customer_name}: ${getStatusLabel(status, order.modality).toLowerCase()}.`,
      getPrevious(changed)
        ? { action: { label: 'Deshacer', onClick: () => void undo(changed, wasNotified) } }
        : undefined
    )
  }

  return { getPrevious, undo, announce, isUndoing: undoStatus.isPending }
}
