import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { ProductSchema, fetchAll } from '@jaby/shared'

interface UseProductsOptions {
  categoryId?: string
  search?: string
  featuredOnly?: boolean
}

async function fetchProducts(options: UseProductsOptions) {
  const data = await fetchAll((from, to) => {
    let query = supabase
      .from('products')
      .select('*')
      .is('deleted_at', null)
      .order('name')
      .order('id')

    if (options.categoryId) {
      query = query.eq('category_id', options.categoryId)
    }

    if (options.featuredOnly) {
      query = query.eq('is_featured', true)
    }

    if (options.search && options.search.trim().length > 0) {
      query = query.ilike('name', `%${options.search.trim()}%`)
    }

    return query.range(from, to)
  })

  return ProductSchema.array().parse(data)
}

export function useProductsRealtime() {
  const queryClient = useQueryClient()

  useEffect(() => {
    // Un cambio de precios avisa una vez por producto: se espera al último para leer el catálogo una vez
    let timer: number | undefined
    const channelName = `db-products-${crypto.randomUUID()}`
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(
          () => queryClient.invalidateQueries({ queryKey: ['products'] }),
          300
        )
      })
      .subscribe()

    return () => {
      window.clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [queryClient])
}

export function useProducts(options: UseProductsOptions = {}) {
  return useQuery({
    queryKey: ['products', options],
    queryFn: () => fetchProducts(options),
    staleTime: Infinity,
  })
}

export function useFeaturedProducts() {
  return useProducts({ featuredOnly: true })
}
