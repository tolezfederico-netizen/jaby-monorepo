import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { formatPrice, getOrderAmounts } from '@jaby/shared'
import type { OrderTrackingType } from '@jaby/shared'
import Footer from '../components/Footer'
import PageHeader from '../components/PageHeader'
import WhatsAppIcon from '../components/WhatsAppIcon'
import { useOrderTracking } from '../hooks/useOrderTracking'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { getTrackingHeadline, getTrackingSteps, type TrackingState } from '../lib/orderTracking'
import {
  buildQuestionMessage,
  buildReservationMessage,
  getStoreWhatsAppUrl,
  padOrderNumber,
} from '../lib/reservationMessage'
import styles from './OrderTrackingPage.module.css'

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** Al llegar del checkout abre WhatsApp, una sola vez: al volver atrás queda esta página. */
function useOpenWhatsAppOnce(state: TrackingState | null) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const opened = useRef(false)

  useEffect(() => {
    if (!state?.openWhatsApp || !state.whatsappUrl || opened.current) return
    opened.current = true
    const url = state.whatsappUrl

    // Primero se saca la marca del historial: si no, recargar o volver lo abriría de nuevo
    void Promise.resolve(
      navigate(pathname + search, { replace: true, state: { whatsappUrl: url } })
    ).then(() => {
      window.location.href = url
    })
  }, [state, navigate, pathname, search])
}

const SEND_LABEL = 'Enviar reserva por WhatsApp'

function WhatsAppLink({ url, label }: { url: string; label: string }) {
  return (
    <a className={styles.whatsappButton} href={url} target="_blank" rel="noopener noreferrer">
      <WhatsAppIcon size={20} />
      {label}
    </a>
  )
}

function OrderDetail({
  order,
  checkoutUrl,
}: {
  order: OrderTrackingType
  checkoutUrl: string | undefined
}) {
  const { data: config } = useStoreConfig()
  // Hasta que llega la configuración no se sabe si los precios se muestran
  const showPrices = config?.show_prices ?? false
  const isDelivery = order.modality === 'delivery'
  const { subtotal, deliveryCost, total } = getOrderAmounts(order)
  const headline = getTrackingHeadline(order.status, order.modality)

  const isPending = order.status === 'pending'
  const whatsappUrl = isPending
    ? (checkoutUrl ??
      getStoreWhatsAppUrl(
        config?.whatsapp_number,
        buildReservationMessage({
          orderNumber: order.order_number,
          modality: order.modality,
          items: order.items,
          total,
          deliveryCost,
          showPrices,
        })
      ))
    : getStoreWhatsAppUrl(config?.whatsapp_number, buildQuestionMessage(order.order_number))

  return (
    <>
      <section className={styles.card}>
        <p className={styles.orderNumber}>Reserva #{padOrderNumber(order.order_number)}</p>
        <div role="status">
          <h2 className={styles.headline}>{headline.title}</h2>
          {headline.text && <p className={styles.text}>{headline.text}</p>}
        </div>

        <ol className={styles.steps}>
          {getTrackingSteps(order).map((step) => (
            <li key={step.label} className={`${styles.step} ${step.isDone ? styles.stepDone : ''}`}>
              <span className={styles.stepLabel}>
                {step.label}
                {!step.isDone && <span className={styles.srOnly}> (falta)</span>}
              </span>
              {step.isDone && step.at && (
                <span className={styles.stepDate}>{formatDateTime(step.at)}</span>
              )}
            </li>
          ))}
        </ol>

        {whatsappUrl && (
          <WhatsAppLink
            url={whatsappUrl}
            label={isPending ? SEND_LABEL : 'Consultar por WhatsApp'}
          />
        )}
      </section>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>{isDelivery ? 'Delivery' : 'Retiro en local'}</h2>
        {!isDelivery && config?.address && <p className={styles.text}>{config.address}</p>}

        <ul className={styles.items}>
          {order.items.map((item, index) => (
            <li key={index} className={styles.item}>
              <span className={styles.qty}>{item.quantity}×</span>
              <span className={styles.itemName}>{item.product_name}</span>
              {showPrices && <span>{formatPrice(item.subtotal)}</span>}
            </li>
          ))}
        </ul>

        {showPrices && (
          <div className={styles.amounts}>
            {deliveryCost > 0 && (
              <>
                <div className={styles.amountRow}>
                  <span>Subtotal</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <div className={styles.amountRow}>
                  <span>Envío</span>
                  <span>{formatPrice(deliveryCost)}</span>
                </div>
              </>
            )}
            <div className={`${styles.amountRow} ${styles.amountTotal}`}>
              <span>Total</span>
              <span>{formatPrice(total)}</span>
            </div>
          </div>
        )}
      </section>
    </>
  )
}

function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const state = useLocation().state as TrackingState | null
  const {
    data: order,
    isPending,
    isFetching,
    refetch,
  } = useOrderTracking(id, searchParams.get('t'))

  useOpenWhatsAppOnce(state)

  return (
    <div className={styles.layout}>
      <PageHeader title="Tu reserva" />
      <main className={styles.page}>
        {order ? (
          <OrderDetail order={order} checkoutUrl={state?.whatsappUrl} />
        ) : isPending ? (
          <section className={styles.card}>
            <p className={styles.text} role="status">
              Cargando tu reserva…
            </p>
          </section>
        ) : order === null ? (
          <section className={styles.card}>
            <h2 className={styles.headline}>No encontramos esta reserva</h2>
            <p className={styles.text}>Revisá que el enlace esté completo.</p>
          </section>
        ) : (
          <section className={styles.card} role="alert">
            <h2 className={styles.headline}>No pudimos cargar tu reserva</h2>
            <p className={styles.text}>
              {state?.whatsappUrl
                ? 'Quedó registrada, pero no pudimos consultar su estado. Revisá la conexión y probá de nuevo.'
                : 'Revisá la conexión y probá de nuevo.'}
            </p>
            <button
              type="button"
              className={styles.retryButton}
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? 'Consultando…' : 'Reintentar'}
            </button>
            {state?.whatsappUrl && <WhatsAppLink url={state.whatsappUrl} label={SEND_LABEL} />}
          </section>
        )}
        <Link to="/" className={styles.catalogLink}>
          Ver catálogo
        </Link>
      </main>
      <Footer />
    </div>
  )
}

export default OrderTrackingPage
