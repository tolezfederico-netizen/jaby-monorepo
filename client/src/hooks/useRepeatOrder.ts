import { useState } from 'react'
import { useCart } from '../context/CartContext'
import type { LastOrderItem } from '../lib/orderStorage'
import { planRepeat } from '../lib/repeatOrder'
import { useProductStatus } from './useProductStatus'
import { useProducts } from './useProducts'

interface RepeatResult {
  /** Cuántas unidades entraron. */
  added: number
  isComplete: boolean
}

const NOTHING: RepeatResult = { added: 0, isComplete: false }

/** Vuelve a poner en el carrito lo que haya de una reserva y cuenta lo que faltó. */
export function useRepeatOrder() {
  const { data: products } = useProducts()
  const { getAvailableFrom } = useProductStatus()
  const { addItem, items: cartItems } = useCart()
  const [message, setMessage] = useState<string | null>(null)
  // Se repitió una parte: queda a la vista qué faltó
  const [isPartial, setIsPartial] = useState(false)

  const reset = () => {
    setMessage(null)
    setIsPartial(false)
  }

  const repeat = (items: LastOrderItem[]): RepeatResult => {
    if (!products) {
      setMessage('Todavía estamos cargando el catálogo. Intentá de nuevo en unos segundos.')
      return NOTHING
    }

    const plan = planRepeat(items, products, cartItems, getAvailableFrom)
    const list = plan.missing.map((item) => `• ${item}`).join('\n')

    if (plan.items.length === 0) {
      setMessage(`No se pudo repetir la reserva:\n${list}`)
      return NOTHING
    }

    plan.items.forEach(({ product, quantity }) => {
      for (let index = 0; index < quantity; index += 1) {
        addItem(product)
      }
    })
    const added = plan.items.reduce((total, item) => total + item.quantity, 0)

    if (plan.missing.length > 0) {
      setIsPartial(true)
      setMessage(`Agregamos lo que había. Quedó afuera:\n${list}`)
      return { added, isComplete: false }
    }
    setMessage(null)
    return { added, isComplete: true }
  }

  return { repeat, reset, message, isPartial }
}
