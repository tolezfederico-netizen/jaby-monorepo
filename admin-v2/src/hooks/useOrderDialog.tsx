import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { OrderStatusType } from '@jaby/shared'
import OrderStatusDialog from '../components/OrderStatusDialog'
import { useUpdateOrderStatus, type OrderWithItemsType } from './useOrders'
import { useOrderUndo } from './useOrderUndo'
import { useToast } from './useToast'

export type AskStatus = (order: OrderWithItemsType, status: OrderStatusType) => void

/**
 * Avanzar o cancelar. Entregar y retirar no se avisan y se pueden deshacer: van con un toque. Lo
 * demás abre la ventana: hay que mostrar `dialog` en la página.
 */
export function useOrderDialog() {
  const queryClient = useQueryClient()
  const updateStatus = useUpdateOrderStatus()
  const showToast = useToast()
  const { announce } = useOrderUndo()
  // La reserva como estaba al abrir: la ventana no cambia si la lista se actualiza atrás
  const [asked, setAsked] = useState<{ order: OrderWithItemsType; status: OrderStatusType } | null>(
    null
  )
  const [closing, setClosing] = useState<string[]>([])

  const complete = async (order: OrderWithItemsType) => {
    if (closing.includes(order.id)) return
    setClosing((ids) => [...ids, order.id])
    try {
      await updateStatus.mutateAsync({ id: order.id, from: order.status, status: 'completed' })
      announce(order, 'completed', false)
    } catch {
      showToast(
        `No se pudo cambiar la reserva de ${order.customer_name}. Fijate cómo figura ahora.`,
        { isLong: true }
      )
    }
    // El botón vuelve recién con la reserva al día: un segundo toque daría error
    await queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] }, { cancelRefetch: false })
    setClosing((ids) => ids.filter((id) => id !== order.id))
  }

  const ask: AskStatus = (order, status) => {
    if (status === 'completed') void complete(order)
    else setAsked({ order, status })
  }

  return {
    ask,
    /** Si se está guardando la entrega o el retiro de esa reserva. */
    isClosing: (id: string) => closing.includes(id),
    dialog: asked && <OrderStatusDialog {...asked} onClose={() => setAsked(null)} />,
  }
}
