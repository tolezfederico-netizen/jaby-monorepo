import { useMutation } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { OrderCreateSchema } from '@jaby/shared'
import type { OrderCreateType } from '@jaby/shared'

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
    // Sin respuesta no se sabe si la reserva se creó: se puede reintentar por la clave de intento
    let message =
      'No pudimos confirmar tu reserva. Revisá la conexión y tocá de nuevo: no se va a duplicar.'
    try {
      const context = await error.context?.json?.()
      if (context?.error) message = context.error
    } catch {
      // Usar el mensaje genérico si no se puede parsear la respuesta
    }
    throw new Error(message)
  }

  if (!data?.order_id || !data?.order_number) {
    throw new Error('Respuesta inválida del servidor')
  }

  return data as CreateOrderResult
}

export function useCreateOrder() {
  return useMutation({
    mutationFn: (payload: OrderCreateType) => {
      const validated = OrderCreateSchema.parse(payload)
      return createOrder(validated)
    },
  })
}
