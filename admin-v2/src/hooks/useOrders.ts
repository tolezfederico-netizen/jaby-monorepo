import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { z } from 'zod'
import { fetchAll, OrderSchema, OrderStatusSchema } from '@jaby/shared'
import type { OrderModalityType, OrderStatusType } from '@jaby/shared'
import { getOrderSearchFilter } from '../lib/orderSearch'

// TODO: mover a shared/schemas/order.ts y exportar desde @jaby/shared
const OrderWithItemsSchema = OrderSchema.extend({
  customer_phone: z.string().nullable().optional(),
  order_items: z
    .array(
      z.object({
        id: z.string().uuid(),
        product_id: z.string().uuid().nullable(),
        product_name: z.string(),
        quantity: z.number(),
        unit_price: z.number(),
        subtotal: z.number(),
      })
    )
    .optional()
    .default([]),
})

export type OrderWithItemsType = z.infer<typeof OrderWithItemsSchema>

// No se traen todos los pedidos de una: PostgREST corta en 1000 filas y la lista crece sin límite.
const RECENT_ORDERS_DAYS = 30
const ORDERS_PAGE_SIZE = 100
const CLOSED_STATUSES = ['completed', 'cancelled'] as const

function getRecentCutoff() {
  return new Date(Date.now() - RECENT_ORDERS_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

// Pedidos activos de los últimos 30 días, más los que siguen abiertos aunque sean más viejos
async function fetchRecentOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('is_archived', false)
    .or(`status.not.in.(${CLOSED_STATUSES.join(',')}),created_at.gte.${getRecentCutoff()}`)
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)

  return OrderWithItemsSchema.array().parse(data)
}

/** Lo reciente y lo abierto, para Inicio. */
export function useOrders() {
  return useQuery({
    queryKey: ['admin', 'orders', 'recent'],
    queryFn: fetchRecentOrders,
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
  })
}

const CLOSED_FILTER = `(${CLOSED_STATUSES.join(',')})`

// De a páginas: si la base cortara en 1000, se perderían justo las que más esperan
async function fetchOpenOrders(isArchived: boolean) {
  const data = await fetchAll((from, to) =>
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('is_archived', isArchived)
      .not('status', 'in', CLOSED_FILTER)
      .order('created_at')
      .order('id')
      .range(from, to)
  )
  return OrderWithItemsSchema.array().parse(data)
}

/** Todas las que siguen abiertas, por viejas que sean. */
export function useOpenOrders() {
  return useQuery({
    queryKey: ['admin', 'orders', 'open'],
    queryFn: () => fetchOpenOrders(false),
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
  })
}

/** Las que se archivaron sin cerrar: retienen el stock y el cliente las ve pendientes. */
export function useArchivedOpenOrders() {
  return useQuery({
    queryKey: ['admin', 'orders', 'archived-open'],
    queryFn: () => fetchOpenOrders(true),
    staleTime: 1000 * 30,
  })
}

export type HistoryFilter = 'all' | 'completed' | 'cancelled' | 'archived'

/** Las cerradas, de la más nueva a la más vieja y de a páginas. */
export function useOrderHistory(filter: HistoryFilter, modality: OrderModalityType | null) {
  return useInfiniteQuery({
    queryKey: ['admin', 'orders', 'history', filter, modality],
    staleTime: 1000 * 30,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const from = pageParam * ORDERS_PAGE_SIZE
      let query = supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('is_archived', filter === 'archived')
        .in(
          'status',
          filter === 'completed' || filter === 'cancelled' ? [filter] : [...CLOSED_STATUSES]
        )
      if (modality) query = query.eq('modality', modality)
      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, from + ORDERS_PAGE_SIZE - 1)

      if (error) throw new Error(error.message)
      return OrderWithItemsSchema.array().parse(data)
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === ORDERS_PAGE_SIZE ? allPages.length : undefined,
  })
}

/** Cuántas muestra como mucho una búsqueda. */
export const SEARCH_LIMIT = 100

/** Busca en todas: abiertas, cerradas y archivadas. */
export function useOrderSearch(text: string) {
  const filter = getOrderSearchFilter(text)
  return useQuery({
    queryKey: ['admin', 'orders', 'search', filter],
    enabled: filter !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .or(filter as string)
        .order('created_at', { ascending: false })
        .limit(SEARCH_LIMIT)
      if (error) throw new Error(error.message)
      return OrderWithItemsSchema.array().parse(data)
    },
  })
}

/** La reserva, si alguna lista ya la trajo: la ficha se abre sin esperar. */
function findLoadedOrder(queryClient: QueryClient, id: string): OrderWithItemsType | undefined {
  for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: ['admin', 'orders'] })) {
    const pages = (data as { pages?: unknown[] } | undefined)?.pages
    const rows = Array.isArray(data) ? data : (pages?.flat() ?? [])
    const found = (rows as OrderWithItemsType[]).find((row) => row?.id === id && row.order_items)
    if (found) return found
  }
  return undefined
}

/** Una reserva; null si no existe. */
export function useOrder(id: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ['admin', 'orders', 'one', id],
    staleTime: 0,
    refetchInterval: 1000 * 60,
    placeholderData: () => findLoadedOrder(queryClient, id),
    queryFn: async () => {
      // Una dirección mal copiada: la base daría error en vez de no encontrarla
      if (!z.string().uuid().safeParse(id).success) return null
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', id)
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data ? OrderWithItemsSchema.parse(data) : null
    },
  })
}

/** Las que esperan al local, para el número del menú: las nuevas y las que hay que preparar. */
export function useWaitingOrdersCount() {
  return useQuery({
    queryKey: ['admin', 'orders', 'waiting-count'],
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 60,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('is_archived', false)
        .in('status', ['pending', 'confirmed'])
      if (error) throw new Error(error.message)
      return count ?? 0
    },
  })
}

interface StatusChange {
  id: string
  /** El estado que se ve en pantalla: si otro ya la cambió, no se toca. */
  from: OrderStatusType
  status: OrderStatusType
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, from, status }: StatusChange) => {
      const validatedStatus = OrderStatusSchema.parse(status)

      // La fecha de cada paso la pone la base, que además rechaza los pasos inválidos
      const { data, error } = await supabase
        .from('orders')
        .update({ status: validatedStatus })
        .eq('id', id)
        .eq('status', from)
        .select('id')

      if (error) throw new Error(error.message)
      if (data.length !== 1) throw new Error('La reserva ya no está en ese estado')
    },
    // También si falla: lo más probable es que otra pantalla ya la haya cambiado
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
      // Cancelar devuelve el stock
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })
}

/** Vuelve al paso anterior, que decide la base. Devuelve cuál es. */
export function useUndoOrderStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, from }: Omit<StatusChange, 'status'>) => {
      const { data, error } = await supabase.rpc('undo_order_status', {
        p_order_id: id,
        p_expected: from,
      })
      // P0001: lo que la base explica para mostrar, como el producto sin stock
      if (error) {
        throw new Error(
          error.code === 'P0001' ? error.message : 'No se pudo deshacer. Revisá la conexión.'
        )
      }
      return OrderStatusSchema.parse(data)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
      // Deshacer una cancelación descuenta el stock
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })
}

export function useDeleteOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('orders').delete().eq('id', id).select()

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) {
        throw new Error(
          'No se encontró el registro a eliminar, o no tenés permisos para eliminarlo'
        )
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
    },
  })
}

export function useArchiveOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, is_archived }: { id: string; is_archived: boolean }) => {
      const { data, error } = await supabase
        .from('orders')
        .update({ is_archived })
        .eq('id', id)
        .select()
        .single()

      if (error) throw new Error(error.message)
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
    },
  })
}
