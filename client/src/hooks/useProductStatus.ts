import type { ProductType } from '@jaby/shared'
import { getAlcoholReopenTime, isAlcoholic } from '../lib/alcohol'
import { getNewProductIds } from '../lib/newProducts'
import { useAppStatus } from './useAppStatus'
import { useCategories } from './useCategories'
import { useProducts } from './useProducts'

/** Lo que las tarjetas y la ficha avisan de cada producto. */
export function useProductStatus() {
  const { config, isAppActive, isStoreOpen, isDeliveryAvailable } = useAppStatus()
  const { data: categories } = useCategories()
  const { data: products } = useProducts()
  // Con el local cerrado la reserva se manda más tarde: el horario de ahora no frena nada
  const alcoholReopenTime =
    isAppActive && isStoreOpen ? getAlcoholReopenTime(config, isDeliveryAvailable) : null

  return {
    newProductIds: getNewProductIds(products ?? []),
    /** Desde qué hora se puede reservar. Null = ahora. */
    getAvailableFrom: (product: ProductType) =>
      alcoholReopenTime && isAlcoholic(product, categories) ? alcoholReopenTime : null,
  }
}
