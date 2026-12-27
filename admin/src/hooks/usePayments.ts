import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { OrderModalitySchema } from '@jaby/shared'
import { supabase } from '../lib/supabase'

const ReviewSchema = z.object({
  payment_id: z.string(),
  order_id: z.string().uuid(),
  reason: z.enum(['cancelled', 'late', 'extra', 'amount_mismatch']),
  amount: z.number().nullable(),
  created_at: z.string(),
})

const ReviewOrderSchema = z.object({
  id: z.string().uuid(),
  order_number: z.number(),
  customer_name: z.string(),
  modality: OrderModalitySchema,
})

export type PaymentReview = z.infer<typeof ReviewSchema> & {
  order: z.infer<typeof ReviewOrderSchema>
}

// Las claves empiezan con ['admin', 'orders']: cancelar o cambiar una reserva también las refresca

/** Pagos que el dueño tiene que resolver, con su reserva (puede ser vieja o estar archivada). */
export function usePaymentReviews() {
  return useQuery({
    queryKey: ['admin', 'orders', 'payment-reviews'],
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
    queryFn: async (): Promise<PaymentReview[]> => {
      const { data, error } = await supabase
        .from('payments_to_review')
        .select('*')
        .order('created_at')
      if (error) throw new Error(error.message)
      const reviews = ReviewSchema.array().parse(data)
      if (reviews.length === 0) return []

      const { data: orderRows, error: ordersError } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, modality')
        .in('id', [...new Set(reviews.map((review) => review.order_id))])
      if (ordersError) throw new Error(ordersError.message)
      const orders = new Map(
        ReviewOrderSchema.array()
          .parse(orderRows)
          .map((order) => [order.id, order])
      )

      return reviews.flatMap((review) => {
        const order = orders.get(review.order_id)
        return order ? [{ ...review, order }] : []
      })
    },
  })
}

/** Si entró plata por la reserva: con eso la base ya no deja eliminarla. */
export function useHasPayment(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'orders', 'has-payment', orderId],
    enabled,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('payment_events')
        .select('payment_id', { count: 'exact', head: true })
        .eq('order_id', orderId)
        .eq('status', 'approved')
      if (error) throw new Error(error.message)
      return (count ?? 0) > 0
    },
  })
}

export function useResolvePayment() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (paymentId: string) => {
      const { data, error } = await supabase
        .from('payment_events')
        .update({ resolved_at: new Date().toISOString() })
        .eq('payment_id', paymentId)
        .eq('status', 'approved')
        .select('payment_id')

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('No se pudo marcar el pago como resuelto')
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
    },
  })
}
