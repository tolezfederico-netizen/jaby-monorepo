import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { ProductSchema, ProductCreateSchema, ProductUpdateSchema, fetchAll } from '@jaby/shared'
import type { ProductCreateType, ProductType, ProductUpdateType } from '@jaby/shared'
import { compressImage } from '../lib/compressImage'

const PRODUCTS_QUERY_KEY = ['admin', 'products']

async function fetchLongOutOfStockProductCount() {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { count, error } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    // La base la pone al marcarlo agotado o al llegar a 0, y la borra al reponer
    .lt('out_of_stock_since', cutoff)
    .is('deleted_at', null)

  if (error) throw new Error(error.message)
  return count ?? 0
}

async function fetchAllProducts() {
  const data = await fetchAll((from, to) =>
    supabase.from('products').select('*').order('name').order('id').range(from, to)
  )

  return ProductSchema.array().parse(data)
}

const onlyListed = (products: ProductType[]) => products.filter((p) => !p.deleted_at)

const onlyDeleted = (products: ProductType[]) =>
  products.filter((p) => p.deleted_at).sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!))

/** Las tres vistas salen de la misma lectura. */
function useProductList(select?: (products: ProductType[]) => ProductType[]) {
  return useQuery({
    queryKey: PRODUCTS_QUERY_KEY,
    queryFn: fetchAllProducts,
    staleTime: 1000 * 60 * 1,
    select,
  })
}

/** Sin los eliminados: es lo que se usa casi siempre. */
export function useProducts() {
  return useProductList(onlyListed)
}

/** Los eliminados, primero el último. */
export function useDeletedProducts() {
  return useProductList(onlyDeleted)
}

/** Con los eliminados: para mostrar la foto de algo ya reservado. */
export function useAllProducts() {
  return useProductList()
}

export function useLongOutOfStockProductCount() {
  return useQuery({
    queryKey: ['admin', 'products', 'long-out-of-stock-count'],
    queryFn: fetchLongOutOfStockProductCount,
    staleTime: 1000 * 60 * 1,
  })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: ProductCreateType) => {
      const validated = ProductCreateSchema.parse(payload)
      const { data, error } = await supabase.from('products').insert(validated).select().single()

      if (error) throw new Error(error.message)
      return ProductSchema.parse(data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
    },
  })
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: ProductUpdateType }) => {
      const validated = ProductUpdateSchema.parse(payload)
      const { data, error } = await supabase
        .from('products')
        .update(validated)
        .eq('id', id)
        .select()
        .single()

      if (error) throw new Error(error.message)
      return ProductSchema.parse(data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
    },
  })
}

/** Pone la marca a varios productos, o la quita con null. Devuelve cómo quedó escrita. */
export function useSetProductsBrand() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ ids, brand }: { ids: string[]; brand: string | null }) => {
      const { data, error } = await supabase.rpc('set_products_brand', {
        p_product_ids: ids,
        p_brand: brand,
      })

      // P0001: rechazo con un mensaje para mostrar
      if (error)
        throw new Error(
          error.code === 'P0001' ? error.message : 'No se pudo guardar. Intentá de nuevo.'
        )
      return data as string | null
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY }),
  })
}

/** Lo marca como eliminado: se puede recuperar. La base lo deja pausado y sin destacar. */
export function useDeleteProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from('products')
        // La fecha que queda es la de la base
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
        .select('id')

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('No se encontró el producto a eliminar')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
    },
  })
}

/** Vuelve pausado. Con la marca en el cambio, la base la escribe como está hoy en los demás. */
export function useRestoreProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, brand }: ProductType) => {
      const { data, error } = await supabase
        .from('products')
        .update({ deleted_at: null, brand: brand ?? null })
        .eq('id', id)
        .select('id')

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('No se encontró el producto a recuperar')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
    },
  })
}

/** Borrado definitivo. */
export function useDestroyProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('products').delete().eq('id', id).select()

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) {
        throw new Error(
          'No se encontró el registro a eliminar, o no tenés permisos para eliminarlo'
        )
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
    },
  })
}

export function useUploadProductImage() {
  return useMutation({
    mutationFn: async (file: File): Promise<string> => {
      const compressed = await compressImage(file, { maxSizeKb: 45, quality: 0.7 })

      // compressImage siempre devuelve JPEG
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`

      const { error } = await supabase.storage
        .from('Productos')
        .upload(fileName, compressed, { contentType: compressed.type, upsert: false })

      if (error) throw new Error(error.message)

      const { data } = supabase.storage.from('Productos').getPublicUrl(fileName)
      return data.publicUrl
    },
  })
}
