import { useEffect } from 'react'
import { useCart } from '../context/CartContext'
import { useOrderTracking } from '../hooks/useOrderTracking'
import { usePendingPayment } from '../hooks/usePendingPayment'
import { getPaymentOutcome, isSameCart, setPendingPayment } from '../lib/onlinePayment'
import { saveLastOrder } from '../lib/orderStorage'

/**
 * Sigue el pago pendiente desde cualquier página, porque de Mercado Pago se puede no volver. El
 * carrito se vacía recién cuando la base dice que está pago.
 */
function PendingPaymentSync() {
  const pending = usePendingPayment()
  const { items, clearCart } = useCart()
  const { data: order } = useOrderTracking(pending?.order_id, pending?.public_token ?? null)

  useEffect(() => {
    // Sin respuesta (undefined) no se sabe: no se toca nada
    if (!pending || order === undefined) return
    const outcome = getPaymentOutcome(order)
    if (outcome === 'waiting') return

    if (outcome === 'paid') {
      saveLastOrder(pending)
      // El navegador solo avisa a las otras pestañas: "Ver mi última reserva" puede estar en esta
      window.dispatchEvent(new Event('storage'))
      if (isSameCart(items, pending.items)) clearCart()
    }
    setPendingPayment(null)
  }, [pending, order, items, clearCart])

  return null
}

export default PendingPaymentSync
