import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

const WithdrawalSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  order_reference: z.string().nullable(),
  customer_name: z.string(),
  customer_phone: z.string().nullable(),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
  order: z
    .object({
      id: z.string().uuid(),
      order_number: z.number(),
      total: z.number(),
      payment_status: z.string(),
    })
    .nullable(),
})

export type Withdrawal = z.infer<typeof WithdrawalSchema>

const QUERY_KEY = ['admin', 'withdrawals']

/** Las solicitudes de arrepentimiento, las más nuevas primero. */
export function useWithdrawals() {
  return useQuery({
    queryKey: QUERY_KEY,
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('withdrawal_requests')
        .select('*, order:orders(id, order_number, total, payment_status)')
        .order('created_at', { ascending: false })
      if (error) throw new Error(error.message)
      return WithdrawalSchema.array().parse(data)
    },
  })
}

export function useSetWithdrawalResolved() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, resolved }: { id: string; resolved: boolean }) => {
      const { data, error } = await supabase
        .from('withdrawal_requests')
        .update({ resolved_at: resolved ? new Date().toISOString() : null })
        .eq('id', id)
        .select('id')
      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('No se pudo guardar')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}

/** La base solo deja borrar las resueltas. */
export function useDeleteWithdrawal() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('withdrawal_requests')
        .delete()
        .eq('id', id)
        .select('id')
      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('No se pudo eliminar')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}
