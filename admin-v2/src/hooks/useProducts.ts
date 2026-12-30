import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { ProductSchema, fetchAll } from '@jaby/shared'
import type { ProductType } from '@jaby/shared'
import { compressImage } from '../lib/compressImage'
import type { ProductChanges } from '../lib/productForm'
import { toSaveError } from './useStock'

const PRODUCTS_QUERY_KEY = ['admin', 'products']
const PHOTOS_BUCKET = 'Productos'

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
function useProductList(
  select?: (products: ProductType[]) => ProductType[],
  refetchInterval?: number
) {
  return useQuery({
    queryKey: PRODUCTS_QUERY_KEY,
    queryFn: fetchAllProducts,
    staleTime: 1000 * 60 * 1,
    refetchInterval,
    select,
  })
}

/** Sin los eliminados: es lo que se usa casi siempre. */
export function useProducts() {
  return useProductList(onlyListed)
}

/** Al día cada minuto: las reservas descuentan solas. */
export function useLiveProducts() {
  return useProductList(onlyListed, 60_000)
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

export interface ProductSave {
  /** Al crear también lo elige la pantalla: un reintento no crea otro. */
  id: string
  isNew?: boolean
  /** Solo lo que cambia. */
  changes: ProductChanges
  /** `before` es el que se veía: si ya es otro, la base no guarda nada. */
  stock?: { before: number | null; after: number | null }
}

/** Crea o edita un producto con su stock, todo o nada. Sin precio no se puede publicar. */
export function useSaveProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, isNew = false, changes, stock }: ProductSave) => {
      const { data, error } = await supabase.rpc('save_product', {
        p_id: id,
        p_is_new: isNew,
        p_product: changes,
        p_stock: stock ?? null,
      })
      if (error) throw toSaveError(error)
      return ProductSchema.parse(data)
    },
    // Con lo que devolvió la base, el interruptor cambia sin esperar a leer toda la lista
    onSuccess: (saved) => {
      queryClient.setQueryData<ProductType[]>(PRODUCTS_QUERY_KEY, (products) =>
        products?.map((product) => (product.id === saved.id ? saved : product))
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY }),
  })
}

// Los ids van en la dirección, que tiene un largo máximo
const IDS_PER_REQUEST = 100

/** Pausa varios juntos, o los vuelve a publicar. */
export function useSetProductsActive() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ ids, isActive }: { ids: string[]; isActive: boolean }) => {
      for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
        const batch = ids.slice(i, i + IDS_PER_REQUEST)
        const { data, error } = await supabase
          .from('products')
          .update({ is_active: isActive })
          .in('id', batch)
          .is('deleted_at', null)
          .select('id')
        if (error) throw new Error(error.message)
        if (data.length !== batch.length) throw new Error('Faltaron productos')
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY }),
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

/** Vuelve como está en `product`, salvo que diga otra cosa: la base lo dejó pausado. Con la marca en el cambio, la base la escribe como está hoy en los demás. */
export function useRestoreProduct() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, brand, is_active, is_featured }: ProductType) => {
      const { data, error } = await supabase
        .from('products')
        .update({ deleted_at: null, brand: brand ?? null, is_active, is_featured })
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
    mutationFn: async ({ id, image_url }: ProductType) => {
      const { data, error } = await supabase.from('products').delete().eq('id', id).select()

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) {
        throw new Error(
          'No se encontró el registro a eliminar, o no tenés permisos para eliminarlo'
        )
      }
      if (image_url) await removeUnusedPhoto(image_url)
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
        .from(PHOTOS_BUCKET)
        .upload(fileName, compressed, { contentType: compressed.type, upsert: false })

      if (error) throw new Error(error.message)

      const { data } = supabase.storage.from(PHOTOS_BUCKET).getPublicUrl(fileName)
      return data.publicUrl
    },
  })
}

/**
 * Borra una foto que ya no usa nadie: un producto duplicado comparte la del original, y uno eliminado
 * la necesita si vuelve. Si falla queda suelta en Storage y nada más.
 */
export async function removeUnusedPhoto(url: string) {
  const path = url.split(`/${PHOTOS_BUCKET}/`)[1]
  // Con carpeta no es de un producto: es el logo
  if (!path || path.includes('/')) return
  const { count, error } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('image_url', url)
  if (error || count !== 0) return
  await supabase.storage.from(PHOTOS_BUCKET).remove([decodeURIComponent(path)])
}
