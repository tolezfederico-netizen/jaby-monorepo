import { getMaxQuantity, isSoldOut, type ProductType } from '@jaby/shared'
import type { CartItem } from '../context/cartReducer'
import type { LastOrderItem } from './orderStorage'

export interface RepeatPlan {
  /** Lo que entra ahora al carrito. */
  items: CartItem[]
  /** Lo que quedó afuera, ya escrito para mostrar. */
  missing: string[]
}

/** El producto de hoy. Las reservas viejas no guardaban el id y se buscan por nombre. */
export function findCurrentProduct(
  item: LastOrderItem,
  products: ProductType[] | undefined
): ProductType | undefined {
  if (item.product_id) return products?.find((product) => product.id === item.product_id)
  const name = item.name.trim().toLocaleLowerCase()
  return products?.find((product) => product.name.trim().toLocaleLowerCase() === name)
}

/** Repite lo que haya: lo que falta se informa y no frena al resto. */
export function planRepeat(
  lastItems: LastOrderItem[],
  products: ProductType[],
  cartItems: CartItem[],
  getAvailableFrom: (product: ProductType) => string | null
): RepeatPlan {
  const items: CartItem[] = []
  const missing: string[] = []

  for (const item of lastItems) {
    const product = findCurrentProduct(item, products)
    if (!product || !product.is_active) {
      missing.push(`${item.name} ya no está disponible`)
      continue
    }
    if (isSoldOut(product)) {
      missing.push(`${item.name} está agotado`)
      continue
    }
    const availableFrom = getAvailableFrom(product)
    if (availableFrom) {
      missing.push(`${item.name} se puede reservar desde las ${availableFrom}`)
      continue
    }

    const inCart = cartItems.find((cartItem) => cartItem.product.id === product.id)?.quantity ?? 0
    const quantity = Math.max(0, Math.min(item.quantity, getMaxQuantity(product) - inCart))
    if (quantity > 0) items.push({ product, quantity })
    if (quantity < item.quantity) {
      const left =
        product.stock == null
          ? 'no se pueden sumar más'
          : product.stock === 1
            ? 'queda 1'
            : `quedan ${product.stock}`
      missing.push(
        `De ${item.name} ${quantity > 0 ? `entraron ${quantity} de ${item.quantity}: ` : ''}${left}${inCart > 0 ? ` y ya tenías ${inCart}` : ''}`
      )
    }
  }

  return { items, missing }
}
