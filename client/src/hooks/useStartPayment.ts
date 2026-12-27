import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getFunctionErrorMessage } from '../lib/functionError'
import { isPaymentUrl } from '../lib/onlinePayment'
import { supabase } from '../lib/supabase'

const GENERIC_ERROR = 'No pudimos abrir el pago. Revisá la conexión y probá de nuevo.'

async function createPayment(orderId: string, token: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('mp-create-preference', {
    body: { order_id: orderId, token },
  })
  if (error) throw new Error(await getFunctionErrorMessage(error, GENERIC_ERROR))
  if (!isPaymentUrl(data?.payment_url)) throw new Error(GENERIC_ERROR)
  return data.payment_url
}

/**
 * Abre el pago de una reserva en Mercado Pago, en esta misma pestaña. No usa useMutation: arranca
 * solo al llegar a la página, y en desarrollo StrictMode lo dejaba esperando para siempre.
 */
export function useStartPayment(orderId: string | undefined, token: string | null) {
  const queryClient = useQueryClient()
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isMounted = useRef(false)

  useEffect(() => {
    isMounted.current = true
    // Al volver atrás desde Mercado Pago, el navegador puede mostrar la página como había quedado
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsStarting(false)
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => {
      isMounted.current = false
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  const startPayment = useCallback(async () => {
    if (!orderId || !token) return
    setIsStarting(true)
    setError(null)
    try {
      const url = await createPayment(orderId, token)
      // Quien ya se fue a otra página de la tienda no sale de ahí. Si sigue, el botón queda
      // ocupado: el navegador todavía tarda en salir.
      if (isMounted.current) window.location.assign(url)
    } catch (err) {
      setIsStarting(false)
      setError(err instanceof Error ? err.message : GENERIC_ERROR)
      // Puede fallar porque ya se pagó o se venció: la página tiene que mostrarlo
      void queryClient.invalidateQueries({ queryKey: ['order_tracking'] })
    }
  }, [orderId, token, queryClient])

  return { startPayment, isStarting, error }
}
