import { useQuery } from '@tanstack/react-query'
import { OrderTrackingSchema } from '@jaby/shared'
import type { OrderTrackingType } from '@jaby/shared'
import { supabase } from '../lib/supabase'
import { isOpenStatus, isUuid } from '../lib/orderTracking'

const REFRESH_MS = 30_000
/** Mientras espera el pago: el aviso de Mercado Pago llega a los pocos segundos. */
const PAYMENT_REFRESH_MS = 5_000

async function fetchOrderTracking(id: string, token: string): Promise<OrderTrackingType | null> {
  const { data, error } = await supabase.rpc('get_order_tracking', {
    p_order_id: id,
    p_token: token,
  })

  if (error) throw new Error(error.message)

  return OrderTrackingSchema.nullable().parse(data)
}

/** `data` es null si la reserva no existe o el código no es el suyo. */
export function useOrderTracking(id: string | undefined, token: string | null) {
  return useQuery({
    queryKey: ['order_tracking', id, token],
    // Un enlace mal copiado no llega a la base: es una reserva que no existe
    queryFn: () => (isUuid(id) && isUuid(token) ? fetchOrderTracking(id, token) : null),
    // Sin Realtime: la tienda no puede leer orders
    refetchInterval: ({ state }) => {
      if (!state.data || !isOpenStatus(state.data.status)) return false
      return state.data.status === 'pending_payment' ? PAYMENT_REFRESH_MS : REFRESH_MS
    },
    refetchOnWindowFocus: true,
    staleTime: 0,
  })
}
