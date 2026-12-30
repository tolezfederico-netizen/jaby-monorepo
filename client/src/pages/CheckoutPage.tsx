import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAppStatus } from '../hooks/useAppStatus'
import { useCart } from '../context/CartContext'
import { useCategories } from '../hooks/useCategories'
import { UnconfirmedOrderError, useCreateOrder } from '../hooks/useCreateOrder'
import { useOrderTracking } from '../hooks/useOrderTracking'
import { usePendingPayment } from '../hooks/usePendingPayment'
import { useProductsRealtime } from '../hooks/useProducts'
import Footer from '../components/Footer'
import PageHeader from '../components/PageHeader'
import { VeredaVacia } from '../components/animations/Esperas'
import {
  formatPhone,
  formatPrice,
  getMaxQuantity,
  getOrderAmounts,
  isSoldOut,
  MAX_ORDER_ITEMS,
  normalizePhone,
  PHONE_HELP,
} from '@jaby/shared'
import type { OrderCreateType, OrderModalityType } from '@jaby/shared'
import {
  canPayAlcoholOnline,
  canReserveAlcohol,
  getAlcoholHours,
  isAlcoholic,
  needsAdult,
} from '../lib/alcohol'
import { getAttempt, type OrderAttempt } from '../lib/attemptKey'
import { forgetCustomer, readCustomer, saveCustomer } from '../lib/customerStorage'
import { canStartPayment, isOnlinePaymentAvailable, setPendingPayment } from '../lib/onlinePayment'
import { readLastOrder, saveLastOrder, type LastOrderSnapshot } from '../lib/orderStorage'
import { getTrackingPath, type TrackingState } from '../lib/orderTracking'
import {
  buildReservationMessage,
  getStoreWhatsAppUrl,
  padOrderNumber,
} from '../lib/reservationMessage'
import { CATALOG_PATH } from '../lib/storefront'
import styles from './CheckoutPage.module.css'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StoreIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 9l1.5-5h15L21 9" />
      <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M5 12v8h14v-8" />
      <path d="M10 20v-4h4v4" />
    </svg>
  )
}

function ScooterIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="17" r="2.5" />
      <circle cx="18" cy="17" r="2.5" />
      <path d="M8.5 17h5l2-8h-3" />
      <path d="M15.5 9L18 17" />
      <path d="M4 8h5v4H4z" />
    </svg>
  )
}

// ─── Cart Summary ─────────────────────────────────────────────────────────────

/** `checkStock` es false mientras lo que falta puede ser de una reserva propia. */
function CartSummary({ checkStock }: { checkStock: boolean }) {
  const { items, removeItem, updateQuantity } = useCart()
  const { showPrices } = useAppStatus()
  const shortItems = checkStock
    ? items.filter(({ product, quantity }) => quantity > getMaxQuantity(product))
    : []

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Tu reserva</h2>
      <ul className={styles.cartList}>
        {items.map(({ product, quantity }) => (
          <li key={product.id} className={styles.cartItem}>
            {product.image_url ? (
              <img
                src={product.image_url}
                alt={product.name}
                className={styles.cartItemImage}
                loading="lazy"
              />
            ) : (
              <div className={styles.cartItemImage} aria-hidden="true" />
            )}
            <div className={styles.cartItemInfo}>
              <span className={styles.cartItemName}>{product.name}</span>
              {product.description?.trim() && (
                <span className={styles.cartItemDescription}>{product.description}</span>
              )}
              {showPrices && product.price != null && (
                <span className={styles.cartItemPrice}>
                  {formatPrice(product.price * quantity)}
                </span>
              )}
            </div>
            <div className={styles.cartItemControls}>
              <button
                className={styles.qtyBtn}
                onClick={() => updateQuantity(product.id, quantity - 1)}
                aria-label={`Quitar una unidad de ${product.name}`}
              >
                −
              </button>
              <span className={styles.qtyValue}>{quantity}</span>
              <button
                className={styles.qtyBtn}
                onClick={() => updateQuantity(product.id, quantity + 1)}
                disabled={quantity >= getMaxQuantity(product)}
                aria-label={`Agregar una unidad de ${product.name}`}
              >
                +
              </button>
              <button
                className={styles.removeBtn}
                onClick={() => removeItem(product.id)}
                aria-label={`Sacar ${product.name} de la reserva`}
              >
                ✕
              </button>
            </div>
          </li>
        ))}
      </ul>
      {shortItems.length > 0 && (
        <div className={styles.minimumNotice} role="status">
          <p>
            No alcanza el stock:{' '}
            {shortItems
              .map(({ product }) =>
                isSoldOut(product)
                  ? `${product.name} (agotado)`
                  : `${product.name} (${product.stock === 1 ? 'queda 1' : `quedan ${product.stock}`})`
              )
              .join(', ')}
            .
          </p>
          <button
            type="button"
            className={styles.noticeButton}
            onClick={() =>
              shortItems.forEach(({ product }) =>
                updateQuantity(product.id, getMaxQuantity(product))
              )
            }
          >
            Ajustar la reserva a lo que queda
          </button>
        </div>
      )}
    </section>
  )
}

// ─── Pago pendiente ───────────────────────────────────────────────────────────

/** La reserva de este dispositivo que todavía se puede pagar, con su número. */
function usePayableOrder() {
  const pending = usePendingPayment()
  const { data: order, dataUpdatedAt } = useOrderTracking(
    pending?.order_id,
    pending?.public_token ?? null
  )
  if (!pending || !order || !canStartPayment(order, dataUpdatedAt)) return null
  return { ...pending, order_number: order.order_number }
}

/** El carrito sigue lleno hasta que se paga: sin este aviso, se podría reservar dos veces. */
function PendingPaymentNotice() {
  const pending = usePayableOrder()
  if (!pending) return null

  return (
    <div className={styles.pendingPayment} role="status">
      <p>
        Tu reserva #{padOrderNumber(pending.order_number)} espera el pago. Si no la pagás, se
        cancela sola.
      </p>
      <Link
        to={getTrackingPath(pending.order_id, pending.public_token)}
        className={styles.pendingPaymentLink}
      >
        Seguir con el pago
      </Link>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function CheckoutPage() {
  useProductsRealtime()
  const navigate = useNavigate()
  const { items, totalItems, totalPrice, clearCart, removeItem } = useCart()
  const {
    isAppActive,
    isStoreOpen,
    isDeliveryAvailable,
    reopensAt,
    deliveryOpensAt,
    config,
    showPrices,
    isLoading,
  } = useAppStatus()
  const { data: categories } = useCategories()
  const createOrder = useCreateOrder()
  const attempt = useRef<OrderAttempt | null>(null)
  const payableOrder = usePayableOrder()

  // El stock que falta puede haberlo descontado una reserva propia: la que espera el pago, la que se
  // está enviando o la que quedó sin respuesta. Pedir que ajuste el carrito haría reservar dos veces.
  const checkStock =
    !payableOrder &&
    (createOrder.isIdle ||
      (createOrder.isError && !(createOrder.error instanceof UnconfirmedOrderError)))

  const [modality, setModality] = useState<OrderModalityType>('pickup')
  const [wantsOnlinePayment, setWantsOnlinePayment] = useState(false)
  const [saved, setSaved] = useState(() => readCustomer())
  const [remember, setRemember] = useState(saved !== null)
  const [isEditing, setIsEditing] = useState(saved === null)
  const [customerName, setCustomerName] = useState(saved?.name ?? '')
  const [address, setAddress] = useState(saved?.address ?? '')
  const [notes, setNotes] = useState('')
  const [phoneArea, setPhoneArea] = useState(saved?.phoneArea ?? '')
  const [phoneNumber, setPhoneNumber] = useState(saved?.phoneNumber ?? '')
  const [marketingConsent, setMarketingConsent] = useState(false)
  const [isAdult, setIsAdult] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const deliveryCost = config?.delivery_cost ?? 0
  const whatsappNumber = config?.whatsapp_number ?? ''
  // Cerrado o en pausa, la reserva se arma igual y se manda al abrir
  const canSend = isAppActive && isStoreOpen
  const hasDelivery = config?.delivery_enabled ?? false
  const isDelivery = modality === 'delivery'

  const mustBeAdult = needsAdult(items, categories)
  const alcoholItems = items.filter(({ product }) => isAlcoholic(product, categories))
  const alcoholHours = getAlcoholHours(config, modality)
  const isAlcoholClosed = canSend && alcoholItems.length > 0 && !canReserveAlcohol(config, modality)
  const alcoholClosedText = `Las bebidas alcohólicas se pueden reservar para ${isDelivery ? 'delivery' : 'retiro'} de ${alcoholHours?.open} a ${alcoholHours?.close}.`

  const acceptsOnlinePayment = isOnlinePaymentAvailable(config, modality)
  const canPayOnline =
    acceptsOnlinePayment &&
    (!canSend || alcoholItems.length === 0 || canPayAlcoholOnline(config, modality))
  const paysOnline = canPayOnline && wantsOnlinePayment

  // Arranca con la modalidad de la última reserva. Una sola vez, al llegar la configuración: después
  // manda lo que elija la persona, aunque el delivery cierre mientras completa los datos.
  const [modalityRestored, setModalityRestored] = useState(false)
  if (config && !modalityRestored) {
    setModalityRestored(true)
    const canChooseDelivery = canSend ? isDeliveryAvailable : config.delivery_enabled
    if (canChooseDelivery && readLastOrder()?.modality === 'delivery') setModality('delivery')
  }

  const deliveryMinimum = config?.delivery_minimum_order ?? 0
  const missingForDelivery = Math.max(0, deliveryMinimum - totalPrice)
  // Con los precios ocultos no se dice cuánto falta: mostraría cuánto suma el carrito
  const deliveryMinimumText = showPrices
    ? `Te faltan ${formatPrice(missingForDelivery)} para el mínimo de delivery (${formatPrice(deliveryMinimum)}).`
    : `El monto mínimo para delivery es de ${formatPrice(deliveryMinimum)}.`

  const finalTotal = totalPrice + (isDelivery ? deliveryCost : 0)
  const isCompact = saved !== null && !isEditing && (!isDelivery || saved.address !== '')

  const handleForget = () => {
    forgetCustomer()
    setSaved(null)
    setRemember(false)
    setIsEditing(true)
    setCustomerName('')
    setAddress('')
    setPhoneArea('')
    setPhoneNumber('')
  }

  // Redirect si el carrito está vacío
  if (items.length === 0) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          backgroundColor: 'var(--color-bg)',
        }}
      >
        <PageHeader title="Tu reserva" backTo={CATALOG_PATH} />
        <div className={styles.emptyCart} style={{ flex: 1 }}>
          <VeredaVacia
            title="Tu carrito está vacío"
            text="Agregá productos desde el catálogo para continuar."
          />
          <button className={styles.backButton} onClick={() => navigate(CATALOG_PATH)}>
            Ver catálogo
          </button>
        </div>
        <Footer />
      </div>
    )
  }

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', backgroundColor: 'var(--color-bg)' }}>
        <PageHeader title="Tu reserva" backTo={CATALOG_PATH} />
        <div className={styles.emptyCart}>
          <p role="status">Cargando...</p>
        </div>
      </div>
    )
  }

  if (!config) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          backgroundColor: 'var(--color-bg)',
        }}
      >
        <PageHeader title="Tu reserva" backTo={CATALOG_PATH} />
        <div className={styles.emptyCart} style={{ flex: 1 }}>
          <p>No pudimos cargar los datos del local. Revisá tu conexión y probá de nuevo.</p>
          <button className={styles.backButton} onClick={() => navigate(CATALOG_PATH)}>
            Volver
          </button>
        </div>
        <Footer />
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!canSend) return

    if (modality === 'delivery' && !isDeliveryAvailable) {
      const opens = deliveryOpensAt ? ` Abre ${deliveryOpensAt}.` : ''
      setError(`El delivery no está disponible ahora.${opens} Podés retirar en el local.`)
      return
    }
    // Un dato recordado que ya no sirve tiene que poder corregirse
    const failData = (message: string) => {
      setIsEditing(true)
      setError(message)
    }

    if (!customerName.trim()) {
      failData('Ingresá tu nombre completo.')
      return
    }
    if (modality === 'delivery' && !address.trim()) {
      failData('Ingresá tu dirección para el delivery.')
      return
    }
    if (modality === 'delivery' && !/\d/.test(address)) {
      failData('Ingresá la dirección con la altura (ej: Av. Corrientes 1234).')
      return
    }
    if (modality === 'delivery' && missingForDelivery > 0) {
      setError(deliveryMinimumText)
      return
    }
    if (items.length > MAX_ORDER_ITEMS) {
      setError(`Podés reservar hasta ${MAX_ORDER_ITEMS} productos distintos por reserva.`)
      return
    }

    if (isAlcoholClosed) {
      setError(`${alcoholClosedText} Sacalas de la reserva para seguir.`)
      return
    }

    if (mustBeAdult && !isAdult) {
      setError('Para reservar tenés que confirmar que sos mayor de 18 años.')
      return
    }

    const customerPhone = normalizePhone(`${phoneArea}${phoneNumber}`)

    if (!customerPhone) {
      failData(`Revisá tu WhatsApp. ${PHONE_HELP}`)
      return
    }

    const orderItems = items.map((i) => ({
      product_id: i.product.id,
      product_name: i.product.name,
      quantity: i.quantity,
      unit_price: i.product.price ?? 0,
      subtotal: (i.product.price ?? 0) * i.quantity,
    }))

    const total = totalPrice
    const finalDeliveryCost = modality === 'delivery' ? deliveryCost : 0

    try {
      const order: OrderCreateType = {
        modality,
        customer_name: customerName.trim(),
        customer_phone: customerPhone,
        customer_address: modality === 'delivery' ? address.trim() : undefined,
        notes: notes.trim() || undefined,
        items: orderItems,
        total,
        delivery_cost: finalDeliveryCost > 0 ? finalDeliveryCost : undefined,
        marketing_consent: marketingConsent || undefined,
        is_adult: (mustBeAdult && isAdult) || undefined,
        payment_method: paysOnline ? 'mercadopago' : undefined,
      }
      attempt.current = getAttempt(attempt.current, order)
      const result = await createOrder.mutateAsync({ ...order, attempt_key: attempt.current.key })

      // Se usan los precios verificados por el servidor; si la función no los devuelve
      // (versión anterior desplegada), se cae a los del carrito
      const verifiedDeliveryCost = result.delivery_cost ?? finalDeliveryCost
      const verifiedTotal = result.total ?? total + verifiedDeliveryCost
      const { subtotal: verifiedItemsTotal } = getOrderAmounts({
        total: verifiedTotal,
        delivery_cost: verifiedDeliveryCost,
      })

      const snapshot: LastOrderSnapshot = {
        items: items.map((item) => ({
          product_id: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price ?? null,
        })),
        total: verifiedItemsTotal,
        modality,
        confirmedAt: new Date().toISOString(),
      }
      if (remember) {
        saveCustomer({
          name: customerName.trim(),
          phoneArea,
          phoneNumber,
          // Un retiro no borra la dirección que ya estaba
          address: address.trim(),
        })
      }

      const { order_id, public_token } = result
      const trackingPath = getTrackingPath(order_id, public_token)

      if (paysOnline) {
        // El carrito queda como está hasta que se acredite el pago (PendingPaymentSync). Mercado Pago
        // se abre desde el seguimiento: al volver atrás, la reserva queda a la vista.
        setPendingPayment({ ...snapshot, order_id, public_token })
        const state: TrackingState = { openPayment: true }
        navigate(trackingPath, { replace: true, state })
        return
      }

      const message = buildReservationMessage({
        orderNumber: result.order_number,
        modality,
        customerName: customerName.trim(),
        address: address.trim(),
        notes: notes.trim(),
        items: result.items ?? orderItems,
        total: verifiedTotal,
        deliveryCost: verifiedDeliveryCost,
        showPrices,
      })

      saveLastOrder({ ...snapshot, order_id, public_token })
      clearCart()

      // El seguimiento abre WhatsApp al llegar: si no se abre, la reserva queda a la vista. Los datos
      // personales del mensaje viajan solo en el historial de esta pestaña, nunca en el enlace.
      const state: TrackingState = {
        whatsappUrl: getStoreWhatsAppUrl(whatsappNumber, message) ?? undefined,
        openWhatsApp: true,
      }
      navigate(trackingPath, { replace: true, state })
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
        return
      }
      setError('No se pudo registrar la reserva. Intentá de nuevo.')
    }
  }

  return (
    <>
      <div className={styles.page}>
        <PageHeader title="Confirmar reserva" backTo={CATALOG_PATH} />

        <div className={styles.desktopLayout}>
          <div className={styles.desktopLeft}>
            <CartSummary checkStock={checkStock} />
          </div>
          <div className={styles.desktopRight}>
            <form id="checkout-form" onSubmit={handleSubmit} className={styles.form}>
              <PendingPaymentNotice />

              {!canSend && (
                <p className={styles.closedNotice} role="status">
                  El local está cerrado. Tu reserva queda guardada en este dispositivo y la podés
                  mandar {reopensAt ? `desde ${reopensAt}` : 'cuando volvamos a tomar reservas'}.
                </p>
              )}

              {/* Modalidad */}
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                  {hasDelivery ? '¿Cómo querés recibirlo?' : 'Cómo la recibís'}
                </h2>
                <div className={styles.modalityOptions}>
                  <button
                    type="button"
                    className={`${styles.modalityBtn} ${modality === 'pickup' ? styles.modalityBtnActive : ''}`}
                    onClick={() => setModality('pickup')}
                  >
                    <span className={styles.modalityBtnTitle}>
                      <StoreIcon />
                      Retiro en local
                    </span>
                    <span className={styles.modalityBtnDesc}>
                      {isOnlinePaymentAvailable(config, 'pickup')
                        ? 'Pasás a buscarla por el local'
                        : 'Pasás a buscarla y pagás en el local'}
                    </span>
                  </button>

                  {hasDelivery && (
                    <button
                      type="button"
                      className={`${styles.modalityBtn} ${modality === 'delivery' ? styles.modalityBtnActive : ''} ${canSend && !isDeliveryAvailable ? styles.modalityBtnDisabled : ''}`}
                      onClick={() => setModality('delivery')}
                      disabled={canSend && !isDeliveryAvailable}
                    >
                      <span className={styles.modalityBtnTitle}>
                        <ScooterIcon />
                        Delivery
                      </span>
                      <span className={styles.modalityBtnDesc}>
                        {canSend && !isDeliveryAvailable
                          ? deliveryOpensAt
                            ? `Abre ${deliveryOpensAt}`
                            : 'No disponible'
                          : deliveryCost > 0
                            ? `Costo de envío: ${formatPrice(deliveryCost)}`
                            : 'Sin costo de envío'}
                      </span>
                    </button>
                  )}
                </div>
                {modality === 'delivery' && missingForDelivery > 0 && (
                  <p className={styles.minimumNotice} role="status">
                    {deliveryMinimumText}
                  </p>
                )}
                {isAlcoholClosed && (
                  <div className={styles.minimumNotice} role="status">
                    <p>
                      {alcoholClosedText} Para seguir ahora, sacá de la reserva:{' '}
                      {alcoholItems.map(({ product }) => product.name).join(', ')}.
                    </p>
                    <button
                      type="button"
                      className={styles.noticeButton}
                      onClick={() => alcoholItems.forEach(({ product }) => removeItem(product.id))}
                      disabled={createOrder.isPending}
                    >
                      Sacarlas de la reserva
                    </button>
                  </div>
                )}
                {acceptsOnlinePayment && !canPayOnline && !isAlcoholClosed && (
                  <p className={styles.minimumNotice} role="status">
                    Está por terminar el horario de venta de bebidas alcohólicas: esta reserva se
                    paga al {isDelivery ? 'recibirla' : 'retirarla'}.
                  </p>
                )}
              </section>

              {/* Forma de pago: solo si el comercio cobra online */}
              {canPayOnline && (
                <section className={styles.section}>
                  <h2 className={styles.sectionTitle}>¿Cómo querés pagar?</h2>
                  <div className={styles.modalityOptions}>
                    <button
                      type="button"
                      className={`${styles.modalityBtn} ${paysOnline ? '' : styles.modalityBtnActive}`}
                      onClick={() => setWantsOnlinePayment(false)}
                      aria-pressed={!paysOnline}
                    >
                      <span className={styles.modalityBtnTitle}>
                        {isDelivery ? 'Pagar al recibir' : 'Pagar al retirar'}
                      </span>
                      <span className={styles.modalityBtnDesc}>
                        {isDelivery ? 'Cuando te la llevamos' : 'En el local, cuando la buscás'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.modalityBtn} ${paysOnline ? styles.modalityBtnActive : ''}`}
                      onClick={() => setWantsOnlinePayment(true)}
                      aria-pressed={paysOnline}
                    >
                      <span className={styles.modalityBtnTitle}>Pagar online</span>
                      <span className={styles.modalityBtnDesc}>Ahora, con Mercado Pago</span>
                    </button>
                  </div>
                </section>
              )}

              {/* Datos del cliente */}
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>Tus datos</h2>

                {isCompact ? (
                  <div className={styles.savedData}>
                    <div className={styles.savedText}>
                      <strong>{customerName}</strong>
                      <span>{formatPhone(normalizePhone(`${phoneArea}${phoneNumber}`) ?? '')}</span>
                      {isDelivery && <span>{address}</span>}
                    </div>
                    <button
                      type="button"
                      className={styles.noticeButton}
                      onClick={() => setIsEditing(true)}
                      disabled={createOrder.isPending}
                    >
                      Cambiar
                    </button>
                  </div>
                ) : (
                  <>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="customer-name">
                        Nombre y apellido *
                      </label>
                      <input
                        type="text"
                        id="customer-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className={styles.input}
                        maxLength={100}
                        placeholder="Juan Pérez"
                        required
                        disabled={createOrder.isPending}
                      />
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="phone-area">
                        WhatsApp *
                      </label>
                      {/* Sin maxLength: al pegar un número con espacios lo cortaría sin avisar */}
                      <div className={styles.phoneRow}>
                        <input
                          id="phone-area"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-area-code"
                          aria-label="Código de área, sin 0"
                          aria-describedby="phone-hint"
                          value={phoneArea}
                          onChange={(e) => setPhoneArea(e.target.value.replace(/\D/g, ''))}
                          className={styles.input}
                          placeholder="11"
                          required
                          disabled={createOrder.isPending}
                        />
                        <input
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-local"
                          aria-label="Número, sin 15"
                          aria-describedby="phone-hint"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                          className={styles.input}
                          placeholder="23456789"
                          required
                          disabled={createOrder.isPending}
                        />
                      </div>
                      <span id="phone-hint" className={styles.fieldHint}>
                        {PHONE_HELP} Te avisamos cuando tu reserva esté lista.
                      </span>
                    </div>

                    {modality === 'delivery' && (
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="customer-address">
                          Dirección *
                        </label>
                        <input
                          type="text"
                          id="customer-address"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className={styles.input}
                          maxLength={200}
                          placeholder="Av. Corrientes 1234, 2° B"
                          required
                          disabled={createOrder.isPending}
                        />
                      </div>
                    )}
                  </>
                )}

                <label className={styles.consentLabel}>
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => {
                      setRemember(e.target.checked)
                      // Desmarcar borra en el momento lo que había guardado
                      if (!e.target.checked) {
                        forgetCustomer()
                        setSaved(null)
                        setIsEditing(true)
                      }
                    }}
                    disabled={createOrder.isPending}
                  />
                  <span>Recordar mis datos en este dispositivo</span>
                </label>
                {saved && (
                  <button
                    type="button"
                    className={styles.forgetButton}
                    onClick={handleForget}
                    disabled={createOrder.isPending}
                  >
                    Borrar mis datos de este dispositivo
                  </button>
                )}

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="order-notes">
                    Notas adicionales (opcional)
                  </label>
                  <textarea
                    id="order-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={styles.textarea}
                    maxLength={300}
                    placeholder={isDelivery ? 'Ej: tocar el timbre del fondo' : 'Ej: paso a las 19'}
                    rows={2}
                    disabled={createOrder.isPending}
                  />
                </div>
              </section>

              {/* Total final */}
              {showPrices && modality === 'delivery' && deliveryCost > 0 && (
                <div className={styles.finalTotal}>
                  <div className={styles.finalTotalRow}>
                    <span>Subtotal</span>
                    <span>{formatPrice(totalPrice)}</span>
                  </div>
                  <div className={styles.finalTotalRow}>
                    <span>Envío</span>
                    <span>{formatPrice(deliveryCost)}</span>
                  </div>
                  <div className={`${styles.finalTotalRow} ${styles.finalTotalRowBold}`}>
                    <span>Total</span>
                    <span>{formatPrice(totalPrice + deliveryCost)}</span>
                  </div>
                </div>
              )}

              <div className={styles.consentBlock}>
                {mustBeAdult && (
                  <label className={styles.consentLabel}>
                    <input
                      type="checkbox"
                      checked={isAdult}
                      onChange={(e) => setIsAdult(e.target.checked)}
                      disabled={createOrder.isPending}
                    />
                    <span>Soy mayor de 18 años *</span>
                  </label>
                )}
                <label className={styles.consentLabel}>
                  <input
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    disabled={createOrder.isPending}
                  />
                  <span>Quiero recibir novedades y promociones por WhatsApp (opcional)</span>
                </label>
                <p className={styles.consentText}>
                  Usamos tus datos (
                  {hasDelivery ? 'nombre, teléfono y dirección' : 'nombre y teléfono'}) para
                  gestionar tu reserva y contactarte por ella. Más información en nuestra{' '}
                  <Link to="/privacidad" className={styles.consentLink}>
                    Política de privacidad
                  </Link>
                  .
                </p>
                <p className={styles.consentText}>
                  {paysOnline
                    ? 'Tenés 15 minutos para pagar en Mercado Pago. Si no pagás, la reserva se cancela sola.'
                    : `La reserva no te obliga a pagar: pagás ${isDelivery ? 'al recibirla' : 'al retirarla en el local'}, y recién ahí se concreta la operación.`}{' '}
                  Al enviarla aceptás los{' '}
                  <Link to="/terminos" className={styles.consentLink}>
                    Términos y condiciones
                  </Link>
                  .
                </p>
              </div>
            </form>
          </div>
        </div>

        {/* Total y botón siempre a la vista */}
        <div className={styles.actionBar}>
          {error && (
            <p className={styles.errorText} role="alert">
              {error}
            </p>
          )}
          <div className={styles.actionRow}>
            <div className={styles.actionTotal}>
              <span>
                {totalItems} {totalItems === 1 ? 'producto' : 'productos'}
              </span>
              {showPrices && <strong>{formatPrice(finalTotal)}</strong>}
            </div>
            <button
              type="submit"
              form="checkout-form"
              className={styles.submitButton}
              disabled={createOrder.isPending || !canSend}
            >
              {createOrder.isPending ? (
                'Enviando reserva...'
              ) : !canSend ? (
                reopensAt ? (
                  `Abre ${reopensAt}`
                ) : (
                  'Sin reservas por ahora'
                )
              ) : paysOnline ? (
                'Reservar y pagar'
              ) : (
                <>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    style={{ flexShrink: 0 }}
                  >
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                  Reservar por WhatsApp
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <Footer />
    </>
  )
}

export default CheckoutPage
