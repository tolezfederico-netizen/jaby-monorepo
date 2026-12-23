import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react'
import { type ProductType } from '@jaby/shared'
import { useProducts } from '../hooks/useProducts'
import { CART_STORAGE_KEY, cartReducer, getInitialCartState, type CartItem } from './cartReducer'

interface CartContextValue {
  items: CartItem[]
  addItem: (product: ProductType) => void
  removeItem: (productId: string) => void
  updateQuantity: (productId: string, quantity: number) => void
  clearCart: () => void
  totalItems: number
  totalPrice: number
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, getInitialCartState)
  const { data: products } = useProducts()

  useEffect(() => {
    if (products) dispatch({ type: 'SYNC_PRODUCTS', products })
  }, [products])

  useEffect(() => {
    try {
      if (state.items.length === 0) {
        window.localStorage.removeItem(CART_STORAGE_KEY)
      } else {
        window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state))
      }
    } catch {
      // localStorage can be unavailable or full; the in-memory cart remains usable.
    }
  }, [state])

  const totalItems = state.items.reduce((sum, i) => sum + i.quantity, 0)
  const totalPrice = state.items.reduce((sum, i) => sum + (i.product.price ?? 0) * i.quantity, 0)

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        addItem: (product) => dispatch({ type: 'ADD_ITEM', product }),
        removeItem: (productId) => dispatch({ type: 'REMOVE_ITEM', productId }),
        updateQuantity: (productId, quantity) =>
          dispatch({ type: 'UPDATE_QUANTITY', productId, quantity }),
        clearCart: () => {
          dispatch({ type: 'CLEAR_CART' })
          try {
            window.localStorage.removeItem(CART_STORAGE_KEY)
          } catch {
            // The reducer state is still cleared if localStorage is unavailable.
          }
        },
        totalItems,
        totalPrice,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de CartProvider')
  return context
}
