import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

const WithdrawalSchema = z.object({ code: z.string() })

export function useRequestWithdrawal() {
  return useMutation({
    mutationFn: async (input: { name: string; phone: string; reference: string }) => {
      const { data, error } = await supabase.rpc('request_withdrawal', {
        p_name: input.name,
        p_phone: input.phone,
        p_order_reference: input.reference || null,
      })
      // Los "raise exception" de la base (P0001) están escritos para quien compra
      if (error) {
        throw new Error(
          error.code === 'P0001'
            ? error.message
            : 'No pudimos registrar la solicitud. Probá de nuevo en unos segundos.'
        )
      }
      return WithdrawalSchema.parse(data)
    },
  })
}
