import { useState } from 'react'
import { formatPrice } from '@jaby/shared'
import { useResolvePayment } from '../hooks/usePayments'
import type { PaymentReview } from '../hooks/usePayments'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import Dialog from './Dialog'

/** "Marcar como resuelto", para cuando la plata se arregló sin un reembolso de Mercado Pago. */
function ResolvePaymentButton({ review }: { review: PaymentReview }) {
  const resolve = useResolvePayment()
  const [isConfirming, setIsConfirming] = useState(false)
  const amount = review.amount != null ? ` de ${formatPrice(review.amount)}` : ''
  const number = String(review.order.order_number).padStart(4, '0')

  const handleResolve = async () => {
    try {
      await resolve.mutateAsync(review.payment_id)
      setIsConfirming(false)
    } catch {
      // Lo dice la ventana
    }
  }

  return (
    <>
      <button type="button" className={buttons.button} onClick={() => setIsConfirming(true)}>
        Marcar como resuelto
      </button>
      {isConfirming && (
        <Dialog
          title={`¿Ya arreglaste el pago${amount} de la reserva #${number}?`}
          onClose={() => !resolve.isPending && setIsConfirming(false)}
          actions={
            <>
              <button
                type="button"
                className={buttons.button}
                onClick={() => setIsConfirming(false)}
                disabled={resolve.isPending}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.primary}`}
                onClick={() => void handleResolve()}
                disabled={resolve.isPending}
              >
                {resolve.isPending ? 'Guardando...' : 'Sí, está resuelto'}
              </button>
            </>
          }
        >
          <p>
            Deja de figurar para revisar. Esto no devuelve plata: los reembolsos se hacen desde
            Mercado Pago.
          </p>
          {resolve.isError && (
            <p className={fields.error} role="alert">
              No se pudo guardar. Revisá la conexión.
            </p>
          )}
        </Dialog>
      )}
    </>
  )
}

export default ResolvePaymentButton
