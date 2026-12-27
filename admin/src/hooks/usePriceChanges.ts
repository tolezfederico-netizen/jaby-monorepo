import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { fetchAll } from '@jaby/shared'
import { supabase } from '../lib/supabase'

const PriceChangeSchema = z.object({
  id: z.string().uuid(),
  created_at: z.string(),
  scope: z.string(),
  // Null = se cambió con la planilla de Excel
  percentage: z.number().nullable(),
  product_count: z.number(),
  undone_at: z.string().nullable(),
  restored_count: z.number().nullable(),
})

const PriceChangeItemSchema = z.object({
  product_id: z.string().uuid(),
  old_price: z.number(),
  new_price: z.number(),
})

export type PriceChange = z.infer<typeof PriceChangeSchema>

const QUERY_KEY = ['admin', 'price-changes']
export const MAX_PRICE_CHANGES = 50

// P0001: rechazo con un mensaje para mostrar
const toError = (error: { code: string; message: string }) =>
  new Error(error.code === 'P0001' ? error.message : 'No se pudo guardar. Intentá de nuevo.')

/** Los últimos cambios de precios, los más nuevos primero. */
export function usePriceChanges() {
  return useQuery({
    queryKey: QUERY_KEY,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('price_changes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(MAX_PRICE_CHANGES)
      if (error) throw new Error(error.message)
      return PriceChangeSchema.array().parse(data)
    },
  })
}

/** Los precios de un cambio. No se modifican más: solo se borran si se elimina el producto. */
export function usePriceChangeItems(changeId: string) {
  return useQuery({
    queryKey: [...QUERY_KEY, changeId],
    queryFn: async () => {
      const data = await fetchAll((from, to) =>
        supabase
          .from('price_change_items')
          .select('product_id, old_price, new_price')
          .eq('change_id', changeId)
          .order('product_id')
          .range(from, to)
      )
      return PriceChangeItemSchema.array().parse(data)
    },
  })
}

function useInvalidatePrices() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    ])
}

interface PriceChangeRequest {
  /** Con el precio que mostró la vista previa: si ya es otro, la base no cambia nada. */
  items: { id: string; price: number }[]
  percentage: number
  rounding: number
  scope: string
}

/** Devuelve cuántos precios cambiaron. */
export function useChangePrices() {
  const invalidate = useInvalidatePrices()

  return useMutation({
    mutationFn: async ({ items, percentage, rounding, scope }: PriceChangeRequest) => {
      const { data, error } = await supabase.rpc('change_prices', {
        p_items: items,
        p_percentage: percentage,
        p_rounding: rounding,
        p_scope: scope,
      })
      if (error) throw toError(error)
      return data as number
    },
    // También si falla: lo más probable es que algún precio ya fuera otro
    onSettled: invalidate,
  })
}

/** Devuelve cuántos precios volvieron. */
export function useUndoPriceChange() {
  const invalidate = useInvalidatePrices()

  return useMutation({
    mutationFn: async ({ id, expected }: { id: string; expected: number }) => {
      const { data, error } = await supabase.rpc('undo_price_change', {
        p_change_id: id,
        p_expected: expected,
      })
      if (error) throw toError(error)
      return data as number
    },
    onSettled: invalidate,
  })
}
