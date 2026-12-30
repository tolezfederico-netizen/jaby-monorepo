import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

/** Lo reservado que todavía está en el local: ya se descontó del stock, pero no se entregó. */
const NOT_DELIVERED = ['pending_payment', 'pending', 'confirmed', 'in_progress']

async function fetchReservedUnits(productId: string) {
  const { data, error } = await supabase
    .from('stock_movements')
    .select('delta, orders!inner(status)')
    .eq('product_id', productId)
    .in('orders.status', NOT_DELIVERED)

  if (error) throw new Error(error.message)
  return data.reduce((total, movement) => total - Number(movement.delta), 0)
}

export function useReservedUnits(productId: string) {
  return useQuery({
    queryKey: ['admin', 'products', 'reserved-units', productId],
    queryFn: () => fetchReservedUnits(productId),
    staleTime: 0,
  })
}

/** Activos sin marcar "Agotado" que están en el umbral o menos. Misma regla que el filtro de Productos. */
export function useLowStockCount(threshold: number | undefined) {
  return useQuery({
    queryKey: ['admin', 'products', 'low-stock-count', threshold],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .eq('is_out_of_stock', false)
        .lte('stock', threshold!)

      if (error) throw new Error(error.message)
      return count ?? 0
    },
    enabled: threshold !== undefined,
    // Lo cambian las reservas, no solo el admin
    refetchInterval: 60_000,
  })
}

export type StockChange =
  | { type: 'add'; units: number }
  | { type: 'sold'; units: number }
  | { type: 'set'; stock: number | null }

/** Cambia el stock y devuelve cómo quedó. */
export function useChangeStock(productId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (change: StockChange): Promise<number | null> => {
      const { data, error } =
        change.type === 'set'
          ? await supabase.rpc('set_stock', { p_product_id: productId, p_stock: change.stock })
          : await supabase.rpc('adjust_stock', {
              p_product_id: productId,
              p_delta: change.type === 'add' ? change.units : -change.units,
              p_reason: change.type === 'add' ? 'adjustment' : 'counter_sale',
            })

      // P0001: rechazo con un mensaje para mostrar
      if (error)
        throw new Error(
          error.code === 'P0001' ? error.message : 'No se pudo guardar. Intentá de nuevo.'
        )
      return data
    },
    // También si falla: lo más probable es que el stock ya fuera otro
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'products'] }),
  })
}
