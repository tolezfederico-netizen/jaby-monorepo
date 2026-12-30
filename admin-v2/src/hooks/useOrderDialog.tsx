import { useState } from 'react'
import type { OrderStatusType } from '@jaby/shared'
import OrderStatusDialog from '../components/OrderStatusDialog'
import type { OrderWithItemsType } from './useOrders'

export type AskStatus = (order: OrderWithItemsType, status: OrderStatusType) => void

/** La ventana para avanzar o cancelar. Hay que mostrar `dialog` en la página. */
export function useOrderDialog() {
  // La reserva como estaba al abrir: la ventana no cambia si la lista se actualiza atrás
  const [asked, setAsked] = useState<{ order: OrderWithItemsType; status: OrderStatusType } | null>(
    null
  )
  const ask: AskStatus = (order, status) => setAsked({ order, status })
  return {
    ask,
    dialog: asked && <OrderStatusDialog {...asked} onClose={() => setAsked(null)} />,
  }
}
