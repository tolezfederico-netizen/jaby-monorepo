import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

const ProductTotalSchema = z.object({
  product_id: z.string().nullable(),
  name: z.string(),
  units: z.number(),
  amount: z.number(),
})

const ModalityTotalSchema = z.object({ orders: z.number(), sold: z.number() })

const SalesReportSchema = z.object({
  grouping: z.enum(['day', 'month']),
  summary: z.object({
    sold: z.number(),
    orders: z.number(),
    average: z.number(),
    units: z.number(),
    delivery_fees: z.number(),
  }),
  modality: z.object({ pickup: ModalityTotalSchema, delivery: ModalityTotalSchema }),
  series: z.array(z.object({ period: z.string(), sold: z.number(), orders: z.number() })),
  top_units: z.array(ProductTotalSchema),
  top_amount: z.array(ProductTotalSchema),
})

const UnsoldSchema = z.object({
  total: z.number(),
  products: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      brand: z.string().nullable(),
      stock: z.number().nullable(),
      created_at: z.string(),
      last_sale: z.string().nullable(),
    })
  ),
})

export type ProductTotal = z.infer<typeof ProductTotalSchema>
export type SalesReport = z.infer<typeof SalesReportSchema>

// Se releen al entrar. Solo Inicio, que queda abierto, las sigue cada tanto
export function useSalesReport(from: string, to: string, refetchInterval?: number) {
  return useQuery({
    queryKey: ['admin', 'reports', 'sales', from, to],
    staleTime: 0,
    refetchInterval,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('sales_report', { p_from: from, p_to: to })
      if (error) throw new Error(error.message)
      return SalesReportSchema.parse(data)
    },
  })
}

export function useUnsoldProducts(days: number) {
  return useQuery({
    queryKey: ['admin', 'reports', 'unsold', days],
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('unsold_products', { p_days: days })
      if (error) throw new Error(error.message)
      return UnsoldSchema.parse(data)
    },
  })
}
