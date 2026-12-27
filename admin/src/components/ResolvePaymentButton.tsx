import { useState } from 'react'
import { createPortal } from 'react-dom'
import { formatPrice } from '@jaby/shared'
import { useResolvePayment } from '../hooks/usePayments'
import type { PaymentReview } from '../hooks/usePayments'
import ConfirmModal from './ConfirmModal'
import styles from './ResolvePaymentButton.module.css'

/** "Marcar como resuelto", para cuando la plata se arregló sin un reembolso de Mercado Pago. */
function ResolvePaymentButton({ review }: { review: PaymentReview }) {
  const resolve = useResolvePayment()
  const [isConfirming, setIsConfirming] = useState(false)
  const amount = review.amount != null ? ` de ${formatPrice(review.amount)}` : ''
  const number = String(review.order.order_number).padStart(4, '0')

  return (
    <span className={styles.wrapper}>
      {resolve.isError && (
        <span className={styles.error} role="alert">
          No se pudo guardar.
        </span>
      )}
      <button
        type="button"
        className={styles.button}
        onClick={() => setIsConfirming(true)}
        disabled={resolve.isPending}
      >
        {resolve.isPending ? 'Guardando...' : 'Marcar como resuelto'}
      </button>
      {isConfirming &&
        createPortal(
          <ConfirmModal
            title="Marcar como resuelto"
            message={`¿Ya arreglaste el pago${amount} de la reserva #${number}? Deja de figurar para revisar. Esto no devuelve plata: los reembolsos se hacen desde Mercado Pago.`}
            confirmLabel="Sí, está resuelto"
            cancelLabel="Volver"
            onConfirm={() => {
              setIsConfirming(false)
              resolve.mutate(review.payment_id)
            }}
            onCancel={() => setIsConfirming(false)}
          />,
          document.body
        )}
    </span>
  )
}

export default ResolvePaymentButton
