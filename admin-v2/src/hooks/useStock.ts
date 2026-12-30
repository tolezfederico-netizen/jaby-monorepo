import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { fetchAll } from '@jaby/shared'
import { supabase } from '../lib/supabase'
import type { getLoadItems, StockMovement, StockTask } from '../lib/stock'

/** Lo reservado que todavía está en el local: ya se descontó del stock, pero no se entregó. */
const NOT_DELIVERED = ['pending_payment', 'pending', 'confirmed', 'in_progress']

async function fetchReservedUnits() {
  const movements = await fetchAll((from, to) =>
    supabase
      .from('stock_movements')
      .select('product_id, delta, orders!inner(status)')
      .in('orders.status', NOT_DELIVERED)
      .order('id')
      .range(from, to)
  )
  const units: Record<string, number> = {}
  for (const { product_id, delta } of movements) {
    units[product_id] = (units[product_id] ?? 0) - Number(delta)
  }
  return units
}

/** Unidades reservadas sin entregar, por producto. */
export function useReservedUnits(enabled = true) {
  return useQuery({
    queryKey: ['admin', 'products', 'reserved-units'],
    queryFn: fetchReservedUnits,
    enabled,
    refetchInterval: 60_000,
  })
}

/** Activos sin marcar "No hay" que están en el umbral o menos. Misma regla que `needsRestock`. */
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

/** La base contestó y no guardó nada. Con cualquier otro error, no se sabe si llegó a guardar. */
export class RejectedError extends Error {}

/** Con código, contestó la base; P0001 es un rechazo con un mensaje para mostrar. */
export function toSaveError({ code, message }: { code?: string; message: string }): Error {
  if (code === 'P0001') return new RejectedError(message)
  if (code) return new RejectedError('No se pudo guardar. Actualizá la página e intentá de nuevo.')
  return new Error('No se pudo guardar. Revisá la conexión e intentá de nuevo.')
}

interface StockLoad {
  /** El mismo en cada reintento: la base no la carga dos veces. */
  id: string
  task: StockTask
  items: ReturnType<typeof getLoadItems>
}

/** Guarda varias cantidades juntas, todo o nada. Devuelve cuántos productos fueron. */
export function useSaveStockLoad() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, task, items }: StockLoad) => {
      const { data, error } = await supabase.rpc('save_stock_load', {
        p_id: id,
        p_reason: task,
        p_items: items,
      })
      if (error) throw toSaveError(error)
      return Number(data)
    },
    // También si falla: lo más probable es que el stock ya fuera otro
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'products'] }),
  })
}

export function useUndoStockLoad() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('undo_stock_load', { p_id: id })
      if (error) throw toSaveError(error)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'products'] }),
  })
}

const MOVEMENTS_PAGE = 50

/** Primero el último. Con `productId`, solo los de ese producto. */
export function useStockMovements(productId: string | null) {
  return useInfiniteQuery({
    // Adentro de products: cambian con cada guardado
    queryKey: ['admin', 'products', 'movements', productId],
    queryFn: async ({ pageParam }) => {
      let query = supabase
        .from('stock_movements')
        .select(
          'id, delta, stock, reason, created_at, products(name, description), orders(id, order_number)'
        )
        .order('created_at', { ascending: false })
        .order('id')
        .range(pageParam, pageParam + MOVEMENTS_PAGE - 1)
      if (productId) query = query.eq('product_id', productId)

      const { data, error } = await query
      if (error) throw new Error(error.message)
      // Sin tipos generados, supabase-js supone que las relaciones son listas
      return data as unknown as StockMovement[]
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.length === MOVEMENTS_PAGE ? pages.length * MOVEMENTS_PAGE : undefined,
    placeholderData: keepPreviousData,
  })
}
