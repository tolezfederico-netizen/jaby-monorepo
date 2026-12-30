import { Link } from 'react-router-dom'
import { useLastOrder } from '../hooks/useLastOrder'
import { useOrderTracking } from '../hooks/useOrderTracking'
import { usePendingPayment } from '../hooks/usePendingPayment'
import type { LastOrderSnapshot } from '../lib/orderStorage'
import { getInProgressText, getTrackingPath, isRecentOrder } from '../lib/orderTracking'
import { padOrderNumber } from '../lib/reservationMessage'
import styles from './OrderInProgress.module.css'

type TrackedOrder = LastOrderSnapshot & { order_id: string; public_token: string }

function isTracked(order: LastOrderSnapshot | null): order is TrackedOrder {
  return !!order?.order_id && !!order.public_token && isRecentOrder(order.confirmedAt, Date.now())
}

function Notice({ saved }: { saved: TrackedOrder }) {
  const { data: order, dataUpdatedAt } = useOrderTracking(saved.order_id, saved.public_token)
  const text = order ? getInProgressText(order, dataUpdatedAt) : null
  if (!order || !text) return null

  return (
    <Link to={getTrackingPath(saved.order_id, saved.public_token)} className={styles.notice}>
      <span>
        <strong>
          Tu reserva #{padOrderNumber(order.order_number)} {text}
        </strong>
        {order.status === 'pending_payment' ? 'Seguir con el pago' : 'Ver cómo va'}
      </span>
      <span className={styles.arrow} aria-hidden="true">
        ›
      </span>
    </Link>
  )
}

// La reserva en curso de este dispositivo, arriba de la portada y del catálogo. La que espera el
// pago va primero: tiene los minutos contados.
function OrderInProgress() {
  const pending = usePendingPayment()
  const lastOrder = useLastOrder()
  const saved = pending ?? lastOrder

  return isTracked(saved) ? <Notice saved={saved} /> : null
}

export default OrderInProgress
