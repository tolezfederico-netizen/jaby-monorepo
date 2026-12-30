import { useState } from 'react'
import { formatPrice } from '@jaby/shared'
import type { OrderStatusType } from '@jaby/shared'
import { useUpdateOrderStatus, type OrderWithItemsType } from '../hooks/useOrders'
import { usePaymentReviews } from '../hooks/usePayments'
import { useToast } from '../hooks/useToast'
import {
  getCancelReasons,
  getOrderMessage,
  getOrderMessageUrl,
  type CancelReason,
} from '../lib/orderMessages'
import { getCancelPaymentWarning, getCharge } from '../lib/orderPayment'
import { getStatusLabel } from '../lib/orderStatus'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import notices from '../styles/notices.module.css'
import Dialog from './Dialog'
import styles from './OrderStatusDialog.module.css'

interface OrderStatusDialogProps {
  order: OrderWithItemsType
  status: OrderStatusType
  onClose: () => void
}

const TITLES: Partial<Record<OrderStatusType, string>> = {
  confirmed: 'Confirmar',
  cancelled: 'Cancelar',
}

/** Cambia el estado de una reserva, con el mensaje para el cliente a la vista. */
function OrderStatusDialog({ order, status, onClose }: OrderStatusDialogProps) {
  const updateStatus = useUpdateOrderStatus()
  const showToast = useToast()
  const { data: reviews = [] } = usePaymentReviews()
  const [reason, setReason] = useState<CancelReason | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null)

  const isCancelling = status === 'cancelled'
  const label = getStatusLabel(status, order.modality)
  const url = getOrderMessageUrl(status, order, reason ?? undefined)
  const message = url && getOrderMessage(status, order, reason ?? undefined)
  const busy = updateStatus.isPending
  // El motivo solo completa el mensaje: sin mensaje no hace falta
  const needsReason = isCancelling && !!url && !reason
  const paymentWarning = getCancelPaymentWarning(
    order,
    reviews.some((review) => review.order_id === order.id)
  )

  const handleClose = () => {
    if (!busy) onClose()
  }

  const change = async (notify: boolean) => {
    if (busy) return
    setHasFailed(false)
    try {
      await updateStatus.mutateAsync({ id: order.id, from: order.status, status })
    } catch {
      setHasFailed(true)
      return
    }
    showToast(`Reserva de ${order.customer_name}: ${label.toLowerCase()}.`)
    if (notify && url) {
      const tab = window.open(url, '_blank')
      if (!tab) {
        setBlockedUrl(url)
        return
      }
      tab.opener = null
    }
    onClose()
  }

  if (blockedUrl) {
    return (
      <Dialog
        title="Falta avisarle"
        onClose={onClose}
        actions={
          <>
            <button type="button" className={buttons.button} onClick={onClose}>
              No avisar
            </button>
            <a
              className={`${buttons.button} ${buttons.primary}`}
              href={blockedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
            >
              Abrir WhatsApp
            </a>
          </>
        }
      >
        <p>La reserva ya cambió, pero el navegador no dejó abrir WhatsApp solo.</p>
      </Dialog>
    )
  }

  return (
    <Dialog
      title={
        TITLES[status]
          ? `${TITLES[status]} la reserva de ${order.customer_name}`
          : `La reserva de ${order.customer_name} pasa a “${label}”`
      }
      onClose={handleClose}
      actions={
        <>
          <button type="button" className={buttons.button} onClick={handleClose} disabled={busy}>
            Volver
          </button>
          {url && (
            <button
              type="button"
              className={`${buttons.button} ${isCancelling ? buttons.danger : ''}`}
              onClick={() => void change(false)}
              disabled={busy || needsReason}
            >
              {isCancelling ? 'Cancelar sin avisar' : 'Sin avisar'}
            </button>
          )}
          <button
            type="button"
            className={`${buttons.button} ${isCancelling ? buttons.dark : buttons.primary}`}
            onClick={() => void change(!!url)}
            disabled={busy || needsReason}
          >
            {busy
              ? 'Guardando...'
              : isCancelling
                ? url
                  ? 'Cancelar y avisar'
                  : 'Cancelar reserva'
                : url
                  ? 'Avisar por WhatsApp'
                  : `Sí, ${label.toLowerCase()}`}
          </button>
        </>
      }
    >
      {paymentWarning && isCancelling && (
        <p className={`${notices.notice} ${notices.danger}`}>{paymentWarning}</p>
      )}

      {isCancelling && url && (
        <>
          <p id="cancel-reason">¿Por qué se cancela?</p>
          <div className={chips.chips} role="group" aria-labelledby="cancel-reason">
            {getCancelReasons(order).map((option) => (
              <button
                key={option.reason}
                type="button"
                className={chips.chip}
                aria-pressed={reason === option.reason}
                onClick={() => setReason(option.reason)}
                disabled={busy}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}

      {status === 'completed' ? (
        <>
          {getCharge(order) === 'collect' && (
            <p>
              Se cobra <strong>{formatPrice(order.total)}</strong> en mano.
            </p>
          )}
          {getCharge(order) === 'paid' && <p>Ya estaba pagada online.</p>}
        </>
      ) : (
        !isCancelling && (
          <p>
            El cliente lo ve en su enlace de seguimiento
            {url ? '; si querés, avisale también por WhatsApp:' : '.'}
          </p>
        )
      )}

      {message && !needsReason && <p className={styles.message}>{renderBold(message)}</p>}
      {needsReason && <p className={styles.soft}>El motivo solo completa el mensaje.</p>}

      {(isCancelling || status === 'completed') && (
        <p className={styles.soft}>
          {isCancelling && 'El stock vuelve solo. '}
          Esto no se puede deshacer.
        </p>
      )}

      {hasFailed && (
        <p className={fields.error} role="alert">
          No se pudo cambiar. Puede que otra pantalla ya la haya cambiado: fijate cómo figura ahora.
        </p>
      )}
    </Dialog>
  )
}

/** Las *negritas* de WhatsApp, como las va a ver el cliente. */
function renderBold(text: string) {
  return text.split('*').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))
}

export default OrderStatusDialog
