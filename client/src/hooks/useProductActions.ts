import { useEffect, useRef, useState } from 'react'
import type { ProductType } from '@jaby/shared'
import { formatPrice } from '@jaby/shared'
import { readFavoriteIds, toggleFavoriteId, writeFavoriteIds } from '../lib/favoritesStorage'

// Acciones de las tarjetas de producto que comparten la home y el catálogo:
// favoritos, compartir y el aviso de "agregado" con el rebote del carrito
export function useProductActions(showPrices: boolean) {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readFavoriteIds())
  const [toastProduct, setToastProduct] = useState<string | null>(null)
  const [toastSecondary, setToastSecondary] = useState<string | null>(null)
  const [cartBumped, setCartBumped] = useState(false)
  const toastTimeoutRef = useRef<number | null>(null)
  const bumpTimeoutRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current)
      if (bumpTimeoutRef.current !== null) window.clearTimeout(bumpTimeoutRef.current)
    },
    []
  )

  const showCartFeedback = (message: string, secondaryMessage?: string) => {
    setToastProduct(message)
    setToastSecondary(secondaryMessage ?? null)
    setCartBumped(true)

    if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current)
    if (bumpTimeoutRef.current !== null) window.clearTimeout(bumpTimeoutRef.current)

    toastTimeoutRef.current = window.setTimeout(() => setToastProduct(null), 1800)
    bumpTimeoutRef.current = window.setTimeout(() => setCartBumped(false), 350)
  }

  const handleProductAdded = (productName: string) => {
    showCartFeedback(`Agregado: ${productName}`)
  }

  const handleToggleFavorite = (productId: string) => {
    setFavoriteIds((currentIds) => {
      const nextIds = toggleFavoriteId(currentIds, productId)
      writeFavoriteIds(nextIds)
      return nextIds
    })
  }

  const handleShareProduct = async (product: ProductType) => {
    const priceText =
      showPrices && product.price != null ? ` Precio: ${formatPrice(product.price)}.` : ''
    const text = `Mirá ${product.name}.${priceText}`
    const url = `${window.location.origin}/producto/${product.id}`

    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }

    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank')
  }

  return {
    favoriteIds,
    toastProduct,
    toastSecondary,
    cartBumped,
    showCartFeedback,
    handleProductAdded,
    handleToggleFavorite,
    handleShareProduct,
  }
}
