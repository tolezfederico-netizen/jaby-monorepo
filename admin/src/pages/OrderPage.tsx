import { useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { formatPhone, formatPrice, getOrderAmounts, toWhatsAppNumber } from '@jaby/shared'
import Dialog from '../components/Dialog'
import LoadError from '../components/LoadError'
import ReminderLink from '../components/ReminderLink'
import ResolvePaymentButton from '../components/ResolvePaymentButton'
import { useNeedsDocument } from '../hooks/useNeedsDocument'
import { useNow } from '../hooks/useNow'
import { useOrderDialog } from '../hooks/useOrderDialog'
import { useOrderUndo } from '../hooks/useOrderUndo'
import {
  useArchiveOrder,
  useDeleteOrder,
  useOrder,
  type OrderWithItemsType,
} from '../hooks/useOrders'
import { useHasPayment, usePaymentReviews } from '../hooks/usePayments'
import { useAllProducts } from '../hooks/useProducts'
import { useToast } from '../hooks/useToast'
import { formatDateTime } from '../lib/formatDateTime'
import { getCharge, getPaymentBadge, REVIEW_LABELS } from '../lib/orderPayment'
import { canCancel, canDelete, getNextStep, getStatusLabel, ORDER_STEPS } from '../lib/orderStatus'
import { getDelay, getStatusDate } from '../lib/orderWait'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import notices from '../styles/notices.module.css'
import tags from '../styles/tags.module.css'
import styles from './OrderPage.module.css'

/** Una reserva, con su propia dirección. */
function OrderPage() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { data: order, isError, refetch } = useOrder(id)

  // La lista de la que se vino, para pasar a la anterior o la siguiente
  const ids = (state as { ids?: string[] } | null)?.ids ?? []
  const position = ids.indexOf(id)
  const previous = ids[position - 1]
  const next = position >= 0 ? ids[position + 1] : undefined

  const goBack = () => {
    // Con la dirección abierta directo no hay adónde volver
    if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1)
    else navigate('/orders')
  }

  const handleBack = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    goBack()
  }

  return (
    <>
      <nav className={styles.nav} aria-label="Moverse entre reservas">
        <Link to="/orders" className={styles.navLink} onClick={handleBack}>
          ← Volver
        </Link>
        {position >= 0 && ids.length > 1 && (
          <span className={styles.siblings}>
            {previous && (
              <Link to={`/orders/${previous}`} state={state} replace className={styles.navLink}>
                Anterior
              </Link>
            )}
            <span>
              {position + 1} de {ids.length}
            </span>
            {next && (
              <Link to={`/orders/${next}`} state={state} replace className={styles.navLink}>
                Siguiente
              </Link>
            )}
          </span>
        )}
      </nav>
      {order ? (
        <>
          {isError && (
            <LoadError
              message="No se pudo actualizar: puede haber cambiado."
              onRetry={() => void refetch()}
            />
          )}
          <OrderDetail key={order.id} order={order} onDeleted={goBack} />
        </>
      ) : isError ? (
        <LoadError message="No se pudo cargar la reserva." onRetry={() => void refetch()} />
      ) : order === null ? (
        <h1 className={styles.name}>No encontramos esa reserva</h1>
      ) : (
        <p role="status">Cargando reserva...</p>
      )}
    </>
  )
}

function OrderDetail({ order, onDeleted }: { order: OrderWithItemsType; onDeleted: () => void }) {
  const now = useNow()
  const { ask, isClosing, dialog } = useOrderDialog()
  const document = useNeedsDocument()
  const { data: products = [] } = useAllProducts()
  const reviewsQuery = usePaymentReviews()

  const isOpen = canCancel(order.status)
  const isDelivery = order.modality === 'delivery'
  const nextStep = order.is_archived ? null : getNextStep(order.status, order.modality)
  const delay = order.is_archived ? null : getDelay(order, now)
  const reviews = (reviewsQuery.data ?? []).filter((review) => review.order_id === order.id)
  const charge = getCharge(order)
  const badge = getPaymentBadge(order)
  const step = ORDER_STEPS.findIndex((status) => status === order.status)
  const { subtotal, deliveryCost, total } = getOrderAmounts(order)

  const dates: [string, string | null | undefined][] = [
    ['Hecha', order.created_at],
    ['Pagada', order.paid_at],
    [getStatusLabel('confirmed', order.modality), order.confirmed_at],
    [getStatusLabel('in_progress', order.modality), order.in_progress_at],
    [getStatusLabel('completed', order.modality), order.completed_at],
    [getStatusLabel('cancelled', order.modality), order.cancelled_at],
  ]

  return (
    <>
      <header className={styles.header}>
        <div>
          <h1 className={styles.name}>{order.customer_name}</h1>
          <p className={styles.soft}>
            #{String(order.order_number).padStart(4, '0')},{' '}
            {isDelivery ? 'delivery' : 'retiro en el local'}.{' '}
            {getStatusLabel(order.status, order.modality)} {timeAgo(getStatusDate(order), now)}.
            {order.is_archived && ' Archivada.'}
          </p>
        </div>
        <div className={styles.main}>
          {delay && <span className={`${tags.tag} ${tags.attention}`}>{delay}</span>}
          {nextStep && (
            <button
              type="button"
              className={`${buttons.button} ${buttons.primary}`}
              onClick={() => ask(order, nextStep.status)}
              disabled={isClosing(order.id)}
            >
              {isClosing(order.id) ? 'Guardando...' : nextStep.label}
            </button>
          )}
        </div>
      </header>

      {step >= 0 && (
        <ol className={styles.steps} aria-label="Pasos de la reserva">
          {ORDER_STEPS.map((status, i) => (
            <li
              key={status}
              className={i === step ? styles.stepCurrent : i < step ? styles.stepDone : undefined}
              aria-current={i === step ? 'step' : undefined}
            >
              {getStatusLabel(status, order.modality)}
            </li>
          ))}
        </ol>
      )}

      <div className={styles.columns}>
        <div className={styles.column}>
          {order.is_archived && isOpen && (
            <div className={`${notices.notice} ${notices.warning}`}>
              <p>Se archivó sin cerrar: el cliente la ve pendiente y retiene el stock.</p>
              <button
                type="button"
                className={buttons.button}
                onClick={() => ask(order, 'cancelled')}
              >
                Cancelarla
              </button>
            </div>
          )}
          {order.status === 'pending_payment' && (
            <p className={notices.notice}>
              Espera el pago online
              {order.payment_expires_at && ` hasta el ${formatDateTime(order.payment_expires_at)}`}.
              Si no paga, se cancela sola.
            </p>
          )}
          {reviews.map((review) => (
            <div key={review.payment_id} className={`${notices.notice} ${notices.danger}`}>
              <p>
                <strong>{REVIEW_LABELS[review.reason]}</strong>
                {review.amount != null && `: ${formatPrice(review.amount)}`}. Si corresponde,
                devolvelo desde Mercado Pago. Operación {review.payment_id}.
              </p>
              <ResolvePaymentButton review={review} />
            </div>
          ))}
          {order.payment_method === 'mercadopago' && reviewsQuery.isError && (
            <p className={fields.error} role="alert">
              No se pudo revisar si hay un pago para resolver.
            </p>
          )}
          {isOpen && document.check(order) && (
            <p className={`${notices.notice} ${notices.warning}`}>
              <span>
                <strong>Pedir documento al {isDelivery ? 'entregar' : 'retirar'}.</strong> Lleva
                productos para mayores de 18.
              </span>
            </p>
          )}
          {isOpen && document.isUnknown && (
            <p className={fields.error} role="alert">
              No se pudo revisar si lleva productos para mayores de 18.
            </p>
          )}
          {order.notes && (
            <p className={notices.notice}>
              <span>
                <strong>Nota del cliente:</strong> {order.notes}
              </span>
            </p>
          )}

          <ul className={styles.items}>
            {order.order_items.map((item) => {
              const image = products.find(({ id }) => id === item.product_id)?.image_url
              return (
                <li key={item.id} className={styles.item}>
                  {image ? (
                    <img src={image} alt="" loading="lazy" className={styles.photo} />
                  ) : (
                    <span className={styles.photo} />
                  )}
                  <span className={styles.product}>
                    <strong>{item.quantity} ×</strong> {item.product_name}
                  </span>
                  <span>{formatPrice(item.subtotal)}</span>
                </li>
              )
            })}
          </ul>

          <dl className={styles.totals}>
            <div>
              <dt>Productos</dt>
              <dd>{formatPrice(subtotal)}</dd>
            </div>
            {isDelivery && (
              <div>
                <dt>Envío</dt>
                <dd>{deliveryCost > 0 ? formatPrice(deliveryCost) : 'Gratis'}</dd>
              </div>
            )}
            <div className={styles.total}>
              <dt>
                {charge === 'paid'
                  ? 'Ya está pagada'
                  : charge === 'collect'
                    ? isDelivery
                      ? 'Cobrar al entregar'
                      : 'Cobrar al retirar'
                    : 'Total'}
              </dt>
              <dd>{formatPrice(total)}</dd>
            </div>
          </dl>
          {badge && (
            <p className={styles.soft}>
              {badge.label}
              {order.paid_amount != null && `: ${formatPrice(order.paid_amount)} por Mercado Pago`}.
            </p>
          )}
        </div>

        <aside className={styles.column}>
          <CustomerBox order={order} />
          <section className={styles.box}>
            <h2>Fechas</h2>
            <dl className={styles.dates}>
              {dates.map(
                ([label, date]) =>
                  date && (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{formatDateTime(date)}</dd>
                    </div>
                  )
              )}
            </dl>
          </section>
          <OrderActions
            order={order}
            onCancel={() => ask(order, 'cancelled')}
            onDeleted={onDeleted}
          />
        </aside>
      </div>
      {dialog}
    </>
  )
}

function CustomerBox({ order }: { order: OrderWithItemsType }) {
  const { customer_phone: phone, customer_address: address } = order
  return (
    <section className={styles.box}>
      <h2>{order.modality === 'delivery' ? 'Entrega' : 'Cliente'}</h2>
      {address && (
        <>
          <p>{address}</p>
          <a
            className={buttons.button}
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver en Maps
          </a>
        </>
      )}
      {phone ? (
        <>
          <p>{formatPhone(phone)}</p>
          <a
            className={buttons.button}
            href={`https://wa.me/${toWhatsAppNumber(phone)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
          {!order.is_archived && <ReminderLink key={order.id} order={order} />}
          {/* En el historial y no en la dirección: es un dato personal */}
          <Link to="/orders" state={{ q: phone }}>
            Ver sus reservas
          </Link>
        </>
      ) : (
        order.anonymized_at && <p className={styles.soft}>Los datos del cliente se borraron.</p>
      )}
    </section>
  )
}

interface OrderActionsProps {
  order: OrderWithItemsType
  onCancel: () => void
  onDeleted: () => void
}

function OrderActions({ order, onCancel, onDeleted }: OrderActionsProps) {
  const showToast = useToast()
  const archive = useArchiveOrder()
  const remove = useDeleteOrder()
  const { getPrevious, undo, isUndoing } = useOrderUndo()
  const [isConfirming, setIsConfirming] = useState(false)
  const hasPayment = useHasPayment(order.id, canDelete(order.status))

  const isOpen = canCancel(order.status)
  const isClosed = !isOpen && order.status !== 'pending_payment'
  const previous = order.is_archived ? null : getPrevious(order)
  const busy = archive.isPending || remove.isPending || isUndoing

  const handleArchive = () => {
    const is_archived = !order.is_archived
    archive.mutate(
      { id: order.id, is_archived },
      { onSuccess: () => showToast(is_archived ? 'Reserva archivada.' : 'Reserva desarchivada.') }
    )
  }

  const handleDelete = async () => {
    try {
      await remove.mutateAsync(order.id)
    } catch {
      return
    }
    showToast('Reserva eliminada.')
    onDeleted()
  }

  return (
    <div className={styles.actions}>
      {previous && (
        <button
          type="button"
          className={buttons.button}
          onClick={() => void undo(order, true)}
          disabled={busy}
        >
          {isUndoing ? 'Guardando...' : `Volver a “${getStatusLabel(previous, order.modality)}”`}
        </button>
      )}
      {(isClosed || order.is_archived) && (
        <button type="button" className={buttons.button} onClick={handleArchive} disabled={busy}>
          {archive.isPending ? 'Guardando...' : order.is_archived ? 'Desarchivar' : 'Archivar'}
        </button>
      )}
      {isOpen && !order.is_archived && (
        <button
          type="button"
          className={`${buttons.button} ${buttons.danger}`}
          onClick={onCancel}
          disabled={busy}
        >
          Cancelar reserva
        </button>
      )}
      {/* Con plata cobrada, la base no deja eliminarla */}
      {hasPayment.data === false && canDelete(order.status) && (
        <button
          type="button"
          className={`${buttons.button} ${buttons.danger}`}
          onClick={() => setIsConfirming(true)}
          disabled={busy}
        >
          Eliminar
        </button>
      )}
      {archive.isError && (
        <p className={fields.error} role="alert">
          No se pudo guardar. Revisá la conexión.
        </p>
      )}
      {isConfirming && (
        <Dialog
          title={`Eliminar la reserva de ${order.customer_name}`}
          onClose={() => !busy && setIsConfirming(false)}
          actions={
            <>
              <button
                type="button"
                className={buttons.button}
                onClick={() => setIsConfirming(false)}
                disabled={busy}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.danger}`}
                onClick={() => void handleDelete()}
                disabled={busy}
              >
                {remove.isPending ? 'Eliminando...' : 'Eliminar'}
              </button>
            </>
          }
        >
          <p>Se borra para siempre y el enlace del cliente deja de andar. No se puede recuperar.</p>
          {remove.isError && (
            <p className={fields.error} role="alert">
              No se pudo eliminar. Revisá la conexión.
            </p>
          )}
        </Dialog>
      )}
    </div>
  )
}

export default OrderPage
