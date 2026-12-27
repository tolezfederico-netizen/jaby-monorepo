import type { ProductType } from '@jaby/shared'
import { getAlcoholReopenTime, isAlcoholic } from '../lib/alcohol'
import { getNewProductIds } from '../lib/newProducts'
import { useAppStatus } from './useAppStatus'
import { useCategories } from './useCategories'
import { useProducts } from './useProducts'

/** Lo que las tarjetas y la ficha avisan de cada producto. */
export function useProductStatus() {
  const { config, isDeliveryAvailable } = useAppStatus()
  const { data: categories } = useCategories()
  const { data: products } = useProducts()
  const alcoholReopenTime = getAlcoholReopenTime(config, isDeliveryAvailable)

  return {
    newProductIds: getNewProductIds(products ?? []),
    /** Desde qué hora se puede reservar. Null = ahora. */
    getAvailableFrom: (product: ProductType) =>
      alcoholReopenTime && isAlcoholic(product, categories) ? alcoholReopenTime : null,
  }
}
