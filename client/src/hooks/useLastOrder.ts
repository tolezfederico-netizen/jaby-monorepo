import { useEffect, useState } from 'react'
import { readLastOrder } from '../lib/orderStorage'

/** La última reserva hecha en este dispositivo, o null. */
export function useLastOrder() {
  const [lastOrder, setLastOrder] = useState(readLastOrder)

  useEffect(() => {
    const handleStorage = () => setLastOrder(readLastOrder())
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  return lastOrder
}
