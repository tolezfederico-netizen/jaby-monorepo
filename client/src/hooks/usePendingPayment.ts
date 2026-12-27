import { useSyncExternalStore } from 'react'
import { getPendingPayment, subscribeToPendingPayment } from '../lib/onlinePayment'

/** La reserva de este dispositivo que espera el pago online, o null. */
export function usePendingPayment() {
  return useSyncExternalStore(subscribeToPendingPayment, getPendingPayment)
}
