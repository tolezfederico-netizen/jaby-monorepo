import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { formatPrice, getArgentinaNow, getOrderAmounts } from '@jaby/shared'
import type { OrderTrackingType } from '@jaby/shared'
import Footer from '../components/Footer'
import PageHeader from '../components/PageHeader'
import WhatsAppIcon from '../components/WhatsAppIcon'
import {
  GloboEscribiendo,
  PerroOlfateando,
  ReservaRegistrada,
} from '../components/animations/Esperas'
import Cuadra from '../home/Cuadra'
import { getDayMoment } from '../home/storeTexts'
import { useAppStatus } from '../hooks/useAppStatus'
import { useOrderTracking } from '../hooks/useOrderTracking'
import { useRepeatOrder } from '../hooks/useRepeatOrder'
import { useStartPayment } from '../hooks/useStartPayment'
import { readLastOrder, type LastOrderItem } from '../lib/orderStorage'
import {
  getPaymentLabel,
  getTrackingAction,
  getTrackingHeadline,
  getTrackingPath,
  getTrackingScene,
  getTrackingSteps,
  isUuid,
  type TrackingState,
} from '../lib/orderTracking'
import {
  buildQuestionMessage,
  buildReservationMessage,
  getStoreWhatsAppUrl,
  padOrderNumber,
} from '../lib/reservationMessage'
import { CATALOG_PATH, IS_CLASSIC } from '../lib/storefront'
import styles from './OrderTrackingPage.module.css'

/** Hoy, la hora; otro día, también la fecha. */
function formatStepDate(iso: string): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  if (date.toDateString() === new Date().toDateString()) return time
  return `${date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}, ${time}`
}

/**
 * Al llegar del checkout abre WhatsApp, una sola vez: al volver atrás queda esta página. Devuelve
 * cómo abrirlo mientras se muestra la animación, o null si no hay nada que abrir.
 */
function useOpenWhatsAppOnce(state: TrackingState | null): (() => void) | null {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const opened = useRef(false)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!state?.openWhatsApp || !state.whatsappUrl || opened.current) return
    opened.current = true
    setUrl(state.whatsappUrl)
    // Se saca la marca del historial antes de salir: si no, recargar o volver lo abriría de nuevo
    void navigate(pathname + search, { replace: true, state: { whatsappUrl: state.whatsappUrl } })
  }, [state, navigate, pathname, search])

  const open = useCallback(() => {
    if (!url) return
    setUrl(null)
    window.location.href = url
  }, [url])

  return url ? open : null
}

/** Al llegar del checkout abre Mercado Pago, una sola vez: al volver atrás queda "Pagar ahora". */
function useOpenPaymentOnce(state: TrackingState | null, openPayment: () => void) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const opened = useRef(false)

  useEffect(() => {
    if (!state?.openPayment || opened.current) return
    opened.current = true
    void navigate(pathname + search, { replace: true, state: null })
    openPayment()
  }, [state, openPayment, navigate, pathname, search])
}

/**
 * Mercado Pago vuelve con datos del pago en la dirección. Se sacan, para que el enlace se pueda
 * compartir, y solo queda si dijo que se aprobó, mientras la base lo confirma.
 */
function useCleanReturnUrl(id: string | undefined, token: string | null) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  useEffect(() => {
    if (!isUuid(id) || !isUuid(token) || !searchParams.has('collection_id')) return
    const state: TrackingState = {
      returnedPaid: searchParams.get('collection_status') === 'approved',
    }
    void navigate(getTrackingPath(id, token), { replace: true, state })
  }, [id, token, searchParams, navigate])
}

const SEND_LABEL = 'Mandar por WhatsApp'

function WhatsAppLink({
  url,
  label,
  isSecondary = false,
}: {
  url: string
  label: string
  isSecondary?: boolean
}) {
  return (
    <a
      className={`${styles.whatsappButton} ${isSecondary ? styles.secondaryButton : ''}`}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      <WhatsAppIcon size={20} />
      {label}
    </a>
  )
}

/** Vuelve a armar la misma reserva y la lleva a confirmar. */
function RepeatButton({ items }: { items: LastOrderItem[] }) {
  const navigate = useNavigate()
  const { repeat, message, isPartial } = useRepeatOrder()

  const handleClick = () => {
    if (isPartial || repeat(items).isComplete) void navigate('/checkout')
  }

  return (
    <>
      {message && (
        <p className={styles.notice} role="alert">
          {message}
        </p>
      )}
      <button type="button" className={styles.primaryButton} onClick={handleClick}>
        {isPartial ? 'Ver mi reserva' : 'Repetir esta reserva'}
      </button>
    </>
  )
}

/** En el dispositivo donde se hizo están los productos exactos; con el enlace, solo los nombres. */
function getRepeatItems(orderId: string | undefined, order: OrderTrackingType): LastOrderItem[] {
  const saved = readLastOrder()
  if (saved && saved.order_id === orderId) return saved.items
  return order.items.map((item) => ({
    name: item.product_name,
    quantity: item.quantity,
    price: null,
  }))
}

function getDirectionsUrl(place: Array<string | null | undefined>): string {
  const destination = encodeURIComponent(place.filter(Boolean).join(', '))
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`
}

interface OrderDetailProps {
  id: string | undefined
  order: OrderTrackingType
  /** Cuándo se consultó. */
  updatedAt: number
  state: TrackingState | null
  payment: { start: () => void; isStarting: boolean; error: string | null }
}

function OrderDetail({ id, order, updatedAt, state, payment }: OrderDetailProps) {
  const { config, isLoading, isAppActive, isStoreOpen, closesAt, reopensAt } = useAppStatus()
  // Hasta que llega la configuración no se sabe si los precios se muestran
  const showPrices = config?.show_prices ?? false
  const isOpen = isAppActive && isStoreOpen
  const isDelivery = order.modality === 'delivery'
  const { subtotal, deliveryCost, total } = getOrderAmounts(order)
  const returnedPaid = state?.returnedPaid ?? false
  const headline = getTrackingHeadline(
    order,
    updatedAt,
    returnedPaid,
    config ? { address: config.address, isOpen, closesAt, reopensAt } : undefined
  )
  const paymentLabel = getPaymentLabel(order, returnedPaid)
  // En la clásica no hay escenas
  const scene = IS_CLASSIC ? null : getTrackingScene(order)

  const suggested = getTrackingAction(order, updatedAt, returnedPaid)
  // Sin la dirección no hay a dónde llevar, y a un local cerrado no se manda a nadie
  const canGo = isOpen && !!config?.address
  const action = suggested === 'directions' && !canGo ? 'write' : suggested
  const canPay = action === 'pay'
  const shouldSend = action === 'send'
  const whatsappUrl = shouldSend
    ? (state?.whatsappUrl ??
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
        {scene && (isLoading || config) && (
          <div className={styles.scene}>
            {config && (
              <Cuadra
                storeName={config.store_name}
                isOpen={isOpen}
                moment={getDayMoment(getArgentinaNow())}
                scene={scene}
              />
            )}
          </div>
        )}

        <ol className={styles.steps}>
          {getTrackingSteps(order).map((step, index, steps) => (
            <li
              key={step.label}
              className={`${styles.step} ${step.isDone ? styles.stepDone : ''} ${
                order.status === 'cancelled' && index === steps.length - 1
                  ? styles.stepCancelled
                  : ''
              }`}
            >
              <span>
                {step.label}
                {!step.isDone && <span className={styles.srOnly}> (falta)</span>}
              </span>
              {step.isDone && step.at && (
                <span className={styles.stepDate}>{formatStepDate(step.at)}</span>
              )}
            </li>
          ))}
        </ol>

        <div role="status">
          <h2 className={styles.headline}>{headline.title}</h2>
          {headline.text && <p className={styles.text}>{headline.text}</p>}
        </div>

        {canPay && (
          <>
            {payment.error && (
              <p className={styles.errorText} role="alert">
                {payment.error}
              </p>
            )}
            <button
              type="button"
              className={styles.primaryButton}
              onClick={payment.start}
              disabled={payment.isStarting}
            >
              {payment.isStarting ? 'Abriendo Mercado Pago…' : 'Pagar ahora'}
            </button>
          </>
        )}

        {action === 'directions' && (
          <a
            className={styles.primaryButton}
            href={getDirectionsUrl([config?.address, config?.neighborhood, config?.municipality])}
            target="_blank"
            rel="noopener noreferrer"
          >
            Cómo llegar
          </a>
        )}
        {action === 'repeat' && <RepeatButton items={getRepeatItems(id, order)} />}

        {whatsappUrl && (
          <WhatsAppLink
            url={whatsappUrl}
            label={shouldSend ? SEND_LABEL : 'Escribirle al local'}
            isSecondary={!shouldSend && action !== 'write'}
          />
        )}
      </section>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>
          Reserva #{padOrderNumber(order.order_number)}
          <span className={styles.modality}>{isDelivery ? 'Delivery' : 'Retiro en local'}</span>
        </h2>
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
        {paymentLabel && (
          <div className={styles.amountRow}>
            <span>Pago</span>
            <span>{paymentLabel}</span>
          </div>
        )}
      </section>
    </>
  )
}

function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('t')
  const state = useLocation().state as TrackingState | null
  const { data: order, dataUpdatedAt, isPending, isFetching, refetch } = useOrderTracking(id, token)
  const { startPayment, isStarting, error: paymentError } = useStartPayment(id, token)

  const openWhatsApp = useOpenWhatsAppOnce(state)
  useOpenPaymentOnce(state, startPayment)
  useCleanReturnUrl(id, token)

  return (
    <div className={styles.layout}>
      <PageHeader title="Tu reserva" backTo={CATALOG_PATH} />
      <main className={`${styles.page} ${order ? styles.pageWithOrder : ''}`}>
        {order ? (
          <OrderDetail
            id={id}
            order={order}
            updatedAt={dataUpdatedAt}
            state={state}
            payment={{ start: startPayment, isStarting, error: paymentError }}
          />
        ) : isPending ? (
          <section className={styles.card}>
            <GloboEscribiendo label="Cargando tu reserva…" />
          </section>
        ) : order === null ? (
          <section className={styles.card}>
            <PerroOlfateando
              title="No encontramos esta reserva"
              text="Revisá que el enlace esté completo."
            />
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
              className={styles.primaryButton}
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? 'Consultando…' : 'Reintentar'}
            </button>
            {state?.whatsappUrl && <WhatsAppLink url={state.whatsappUrl} label={SEND_LABEL} />}
          </section>
        )}
        <Link to={CATALOG_PATH} className={styles.catalogLink}>
          Ver catálogo
        </Link>
      </main>
      <Footer />
      {openWhatsApp && <ReservaRegistrada onContinue={openWhatsApp} />}
    </div>
  )
}

export default OrderTrackingPage
