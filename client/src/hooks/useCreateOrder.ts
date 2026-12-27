import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getFunctionErrorMessage } from '../lib/functionError'
import { supabase } from '../lib/supabase'
import { OrderCreateSchema } from '@jaby/shared'
import type { OrderCreateType } from '@jaby/shared'

/** Sin respuesta no se sabe si la reserva se creó: se puede reintentar por la clave de intento. */
export class UnconfirmedOrderError extends Error {}

interface CreateOrderResult {
  order_id: string
  public_token: string
  order_number: number
  // Valores verificados por el servidor (opcionales por compatibilidad con versiones previas de la función)
  total?: number
  delivery_cost?: number
  items?: Array<{ product_id: string; product_name: string; quantity: number; subtotal: number }>
}

async function createOrder(payload: OrderCreateType): Promise<CreateOrderResult> {
  const { data, error } = await supabase.functions.invoke('create-order', {
    body: payload,
  })

  if (error) {
    const message = await getFunctionErrorMessage(error, '')
    if (message) throw new Error(message)
    throw new UnconfirmedOrderError(
      'No pudimos confirmar tu reserva. Revisá la conexión y tocá de nuevo: no se va a duplicar.'
    )
  }

  if (!data?.order_id || !data?.order_number) {
    throw new Error('Respuesta inválida del servidor')
  }

  return data as CreateOrderResult
}

export function useCreateOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: OrderCreateType) => {
      const validated = OrderCreateSchema.parse(payload)
      return createOrder(validated)
    },
    // El rechazo puede ser porque el local marcó una categoría con alcohol: así aparece la casilla
    onError: () => queryClient.invalidateQueries({ queryKey: ['categories'] }),
    // La reserva descuenta stock, y un rechazo puede ser porque ya no quedaba
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
    },
  })
}
