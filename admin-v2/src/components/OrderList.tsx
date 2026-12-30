import { Link } from 'react-router-dom'
import { formatPrice } from '@jaby/shared'
import { useNeedsDocument } from '../hooks/useNeedsDocument'
import { useNow } from '../hooks/useNow'
import { useOrderDialog, type AskStatus } from '../hooks/useOrderDialog'
import type { OrderWithItemsType } from '../hooks/useOrders'
import { usePaymentReviews } from '../hooks/usePayments'
import { getCharge, getPaymentBadge } from '../lib/orderPayment'
import { canCancel, getNextStep, getStatusLabel } from '../lib/orderStatus'
import { getDelay, getStatusDate, isAbandoned } from '../lib/orderWait'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import tags from '../styles/tags.module.css'
import ReminderLink from './ReminderLink'
import styles from './OrderList.module.css'

interface OrderListProps {
  title: string
  orders: OrderWithItemsType[]
  /** Qué decir si no hay; sin esto, el bloque no se muestra. */
  empty?: string
  /** El color del punto. */
  tone?: 'new' | 'prepare' | 'ready'
  /** Con más páginas por traer, el total no se sabe. */
  hideCount?: boolean
  /** En la ficha de un cliente son todas suyas: se nombran por el número. */
  hideCustomer?: boolean
}

/** Un bloque de reservas, con el paso siguiente de cada una a mano. */
function OrderList({
  title,
  orders,
  empty,
  tone,
  hideCount,
  hideCustomer = false,
}: OrderListProps) {
  const now = useNow()
  const document = useNeedsDocument()
  const { data: reviews = [] } = usePaymentReviews()
  const { ask, isClosing, dialog } = useOrderDialog()
  const ids = orders.map(({ id }) => id)

  return (
    <>
      {(orders.length > 0 || empty) && (
        <section className={styles.block}>
          <h2 className={styles.title}>
            <i className={`${styles.dot} ${tone ? styles[tone] : ''}`} aria-hidden="true" />
            {title}
            {!hideCount && orders.length > 0 && (
              <span className={styles.count}>{orders.length}</span>
            )}
          </h2>
          {orders.length === 0 ? (
            <p className={styles.empty}>{empty}</p>
          ) : (
            <ul className={styles.list}>
              {orders.map((order) => (
                <OrderRow
                  key={order.id}
                  order={order}
                  now={now}
                  ids={ids}
                  hideCustomer={hideCustomer}
                  needsDocument={canCancel(order.status) && document.check(order)}
                  hasReview={reviews.some((review) => review.order_id === order.id)}
                  isClosing={isClosing(order.id)}
                  onAsk={ask}
                />
              ))}
            </ul>
          )}
        </section>
      )}
      {/* Afuera del bloque: al avanzar la última, el bloque se va y la ventana sigue */}
      {dialog}
    </>
  )
}

interface OrderRowProps {
  order: OrderWithItemsType
  now: number
  ids: string[]
  hideCustomer: boolean
  needsDocument: boolean
  hasReview: boolean
  isClosing: boolean
  onAsk: AskStatus
}

function OrderRow({
  order,
  now,
  ids,
  hideCustomer,
  needsDocument,
  hasReview,
  isClosing,
  onAsk,
}: OrderRowProps) {
  const number = `#${String(order.order_number).padStart(4, '0')}`
  const delay = order.is_archived ? null : getDelay(order, now)
  const isStale = canCancel(order.status) && (order.is_archived || isAbandoned(order, now))
  const nextStep = getNextStep(order.status, order.modality)
  const isOpen = nextStep !== null
  const charge = getCharge(order)
  const badge = getPaymentBadge(order)

  return (
    <li className={styles.row}>
      <div className={styles.who}>
        <Link to={`/orders/${order.id}`} state={{ ids }} className={styles.name}>
          {hideCustomer ? number : order.customer_name}
        </Link>
        {!hideCustomer && <span className={styles.number}>{number}</span>}
      </div>

      <div className={styles.items}>
        <p className={styles.products}>
          {order.order_items.map((item) => `${item.quantity} ${item.product_name}`).join(', ')}
        </p>
        {(needsDocument || order.notes) && (
          <p className={styles.marks}>
            {needsDocument && (
              <span className={`${tags.tag} ${tags.outline}`}>Pedir documento</span>
            )}
            {order.notes && <span className={tags.tag}>Con nota</span>}
          </p>
        )}
      </div>

      <span className={styles.modality}>
        {order.modality === 'delivery' ? 'Delivery' : 'Retiro'}
      </span>

      <div className={styles.wait}>
        {delay && <span className={`${tags.tag} ${tags.attention}`}>{delay}</span>}
        <span className={styles.ago}>{timeAgo(getStatusDate(order), now)}</span>
      </div>

      <div className={styles.charge}>
        {charge === 'collect' ? (
          <span>
            Cobrar <strong>{formatPrice(order.total)}</strong>
          </span>
        ) : charge === 'paid' ? (
          <span className={`${tags.tag} ${tags.ok}`}>Pagada</span>
        ) : (
          <>
            {order.status !== 'cancelled' && <span>{formatPrice(order.total)}</span>}
            {!isOpen && (
              <span className={tags.tag}>{getStatusLabel(order.status, order.modality)}</span>
            )}
          </>
        )}
        {hasReview ? (
          <span className={`${tags.tag} ${tags.danger}`}>Pago para revisar</span>
        ) : (
          badge &&
          badge.tone !== 'ok' && (
            <span className={`${tags.tag} ${badge.tone === 'warning' ? tags.danger : ''}`}>
              {badge.label}
            </span>
          )
        )}
      </div>

      <div className={styles.actions}>
        {isStale ? (
          <button
            type="button"
            className={`${buttons.button} ${buttons.danger}`}
            aria-label={`Cancelar la reserva de ${order.customer_name}`}
            onClick={() => onAsk(order, 'cancelled')}
          >
            Cancelar reserva
          </button>
        ) : (
          nextStep && (
            <button
              type="button"
              className={`${buttons.button} ${delay ? buttons.primary : ''}`}
              aria-label={`${nextStep.label}: ${order.customer_name}`}
              onClick={() => onAsk(order, nextStep.status)}
              disabled={isClosing}
            >
              {isClosing ? 'Guardando...' : nextStep.label}
            </button>
          )
        )}
        {delay === 'Sin retirar' && !isStale && <ReminderLink order={order} />}
      </div>
    </li>
  )
}

export default OrderList
