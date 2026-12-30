import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { CategorySchema, CategoryCreateSchema, CategoryUpdateSchema } from '@jaby/shared'
import type { CategoryCreateType, CategoryUpdateType, CategoryType } from '@jaby/shared'
import { toSaveError } from './useStock'

const CATEGORIES_QUERY_KEY = ['admin', 'categories']

async function fetchAllCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('name')

  if (error) throw error
  return CategorySchema.array().parse(data)
}

export function useCategories() {
  return useQuery({
    queryKey: CATEGORIES_QUERY_KEY,
    queryFn: fetchAllCategories,
  })
}

export function useCreateCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: CategoryCreateType) => {
      const validated = CategoryCreateSchema.parse(payload)
      // Al final: sin orden nacería con 0, adelante de las ordenadas
      const last = Math.max(
        0,
        ...(queryClient.getQueryData<CategoryType[]>(CATEGORIES_QUERY_KEY) ?? []).map(
          ({ sort_order }) => sort_order
        )
      )
      const { data, error } = await supabase
        .from('categories')
        .insert({ ...validated, sort_order: last + 1 })
        .select()
        .single()

      if (error) throw error
      return CategorySchema.parse(data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY })
    },
  })
}

export function useDeleteCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('categories').delete().eq('id', id).select()

      if (error) throw error
      if (!data || data.length === 0) {
        throw new Error(
          'No se encontró el registro a eliminar, o no tenés permisos para eliminarlo'
        )
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY })
    },
  })
}

export function useUpdateCategory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: CategoryUpdateType }) => {
      const validated = CategoryUpdateSchema.parse(payload)
      const { data, error } = await supabase
        .from('categories')
        .update(validated)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error
      return CategorySchema.parse(data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY })
    },
  })
}

/** Guarda el orden de todas. En la pantalla se ve en el momento. */
export function useSortCategories() {
  const queryClient = useQueryClient()

  return useMutation({
    // De a uno por vez y en orden: tocar rápido varias veces no los cruza
    scope: { id: 'sort-categories' },
    mutationFn: async (sorted: CategoryType[]) => {
      const { error } = await supabase.rpc('sort_categories', { p_ids: sorted.map(({ id }) => id) })
      if (error) throw toSaveError(error)
    },
    onMutate: async (sorted) => {
      await queryClient.cancelQueries({ queryKey: CATEGORIES_QUERY_KEY })
      queryClient.setQueryData(CATEGORIES_QUERY_KEY, sorted)
    },
    onSettled: () => {
      // Con otro cambio esperando, leer ahora mostraría el orden de antes
      if (
        queryClient.isMutating({
          predicate: ({ options }) => options.scope?.id === 'sort-categories',
        }) <= 1
      ) {
        return queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY })
      }
    },
  })
}
