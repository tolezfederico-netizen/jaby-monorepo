import { MAX_ITEM_QUANTITY, type ProductType } from '@jaby/shared'

export const CART_STORAGE_KEY = 'antojos-express-cart'

export interface CartItem {
  product: ProductType
  quantity: number
}

interface CartState {
  items: CartItem[]
}

type CartAction =
  | { type: 'ADD_ITEM'; product: ProductType }
  | { type: 'REMOVE_ITEM'; productId: string }
  | { type: 'UPDATE_QUANTITY'; productId: string; quantity: number }
  | { type: 'CLEAR_CART' }
  | { type: 'SYNC_PRODUCTS'; products: ProductType[] }

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_ITEM': {
      const existing = state.items.find((i) => i.product.id === action.product.id)
      if (existing) {
        if (existing.quantity >= MAX_ITEM_QUANTITY) return state
        return {
          items: state.items.map((i) =>
            i.product.id === action.product.id ? { ...i, quantity: i.quantity + 1 } : i
          ),
        }
      }
      return { items: [...state.items, { product: action.product, quantity: 1 }] }
    }
    case 'REMOVE_ITEM':
      return { items: state.items.filter((i) => i.product.id !== action.productId) }
    case 'UPDATE_QUANTITY':
      if (action.quantity <= 0) {
        return { items: state.items.filter((i) => i.product.id !== action.productId) }
      }
      return {
        items: state.items.map((i) =>
          i.product.id === action.productId
            ? { ...i, quantity: Math.min(action.quantity, MAX_ITEM_QUANTITY) }
            : i
        ),
      }
    case 'CLEAR_CART':
      return { items: [] }
    case 'SYNC_PRODUCTS': {
      // El carrito guardado puede tener precios viejos: se reemplaza cada producto por su versión
      // actual del catálogo. Si ya no existe se deja como está y el servidor lo rechaza al confirmar.
      const byId = new Map(action.products.map((product) => [product.id, product]))
      let changed = false
      const items = state.items.map((item) => {
        const current = byId.get(item.product.id)
        if (!current || current === item.product) return item
        changed = true
        return { ...item, product: current }
      })
      return changed ? { items } : state
    }
    default:
      return state
  }
}

function isPersistedCartState(value: unknown): value is CartState {
  if (!value || typeof value !== 'object' || !Array.isArray((value as CartState).items)) {
    return false
  }

  return (value as CartState).items.every(
    (item) =>
      item &&
      typeof item === 'object' &&
      item.product &&
      typeof item.product === 'object' &&
      typeof item.product.id === 'string' &&
      typeof item.product.name === 'string' &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0
  )
}

export function getInitialCartState(): CartState {
  try {
    const stored = window.localStorage.getItem(CART_STORAGE_KEY)
    if (!stored) return { items: [] }

    const parsed: unknown = JSON.parse(stored)
    return isPersistedCartState(parsed) ? parsed : { items: [] }
  } catch {
    return { items: [] }
  }
}
