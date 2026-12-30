import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { formatPrice } from '@jaby/shared'
import { useAppStatus } from '../hooks/useAppStatus'
import { useProductStatus } from '../hooks/useProductStatus'
import { useProducts } from '../hooks/useProducts'
import { useCart } from '../context/CartContext'
import { readLastOrder, type LastOrderSnapshot } from '../lib/orderStorage'
import { getTrackingPath } from '../lib/orderTracking'
import { findCurrentProduct, planRepeat } from '../lib/repeatOrder'
import styles from './LastOrderSummary.module.css'

interface LastOrderSummaryProps {
  onRepeatSuccess?: (productCount: number) => void
}

function LastOrderSummary({ onRepeatSuccess }: LastOrderSummaryProps) {
  const [lastOrder, setLastOrder] = useState<LastOrderSnapshot | null>(() => readLastOrder())
  const [isOpen, setIsOpen] = useState(false)
  const [repeatError, setRepeatError] = useState<string | null>(null)
  // Se repitió una parte: queda a la vista qué faltó
  const [repeatedPartly, setRepeatedPartly] = useState(false)
  const navigate = useNavigate()
  const { data: products } = useProducts()
  const { getAvailableFrom } = useProductStatus()
  const { showPrices } = useAppStatus()
  const { addItem, items: cartItems } = useCart()

  useEffect(() => {
    const handleStorage = () => setLastOrder(readLastOrder())
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  if (!lastOrder) return null

  const repeatOrder = () => {
    if (!products) {
      setRepeatError('Todavía estamos cargando el catálogo. Intentá de nuevo en unos segundos.')
      return
    }

    const plan = planRepeat(lastOrder.items, products, cartItems, getAvailableFrom)
    const list = plan.missing.map((item) => `• ${item}`).join('\n')

    if (plan.items.length === 0) {
      setRepeatError(`No se pudo repetir la reserva:\n${list}`)
      return
    }

    plan.items.forEach(({ product, quantity }) => {
      for (let index = 0; index < quantity; index += 1) {
        addItem(product)
      }
    })
    onRepeatSuccess?.(plan.items.reduce((total, item) => total + item.quantity, 0))

    if (plan.missing.length > 0) {
      setRepeatedPartly(true)
      setRepeatError(`Agregamos lo que había. Quedó afuera:\n${list}`)
      return
    }
    setIsOpen(false)
    setRepeatError(null)
  }

  const confirmedDate = new Date(lastOrder.confirmedAt)
  const confirmedAt = `${confirmedDate.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} · ${confirmedDate.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`
  const modality = lastOrder.modality === 'delivery' ? 'Delivery' : 'Retiro en local'

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => {
          setRepeatError(null)
          setRepeatedPartly(false)
          setIsOpen(true)
        }}
      >
        <span className={styles.triggerIcon} aria-hidden="true">
          ↺
        </span>
        <span>Ver mi última reserva</span>
      </button>

      {isOpen &&
        createPortal(
          <div className={styles.overlay} role="presentation" onClick={() => setIsOpen(false)}>
            <section
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="last-order-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className={styles.modalHeader}>
                <div className={styles.headerMain}>
                  <span className={styles.headerIcon} aria-hidden="true">
                    ↺
                  </span>
                  <div>
                    <h2 id="last-order-title">Tu última reserva</h2>
                    <p className={styles.subtitle}>
                      {modality} · {confirmedAt}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.closeButton}
                  onClick={() => setIsOpen(false)}
                  aria-label="Cerrar"
                >
                  ×
                </button>
              </div>

              <ul className={styles.items}>
                {lastOrder.items.map((item, index) => (
                  <li key={`${item.name}-${index}`} className={styles.item}>
                    <span className={styles.qty}>{item.quantity}×</span>
                    <span className={styles.itemInfo}>
                      <span className={styles.itemName}>{item.name}</span>
                      {findCurrentProduct(item, products)?.description?.trim() && (
                        <span className={styles.itemDescription}>
                          {findCurrentProduct(item, products)?.description}
                        </span>
                      )}
                    </span>
                    {showPrices && item.price != null && (
                      <span className={styles.itemPrice}>
                        {formatPrice(item.price * item.quantity)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              {showPrices && (
                <>
                  <div className={styles.total}>
                    <span>Total</span>
                    <strong>{formatPrice(lastOrder.total)}</strong>
                  </div>
                  <p className={styles.note}>
                    Al repetirlo se usan los precios actuales del catálogo.
                  </p>
                </>
              )}

              {repeatError && (
                <p className={styles.repeatError} role="alert">
                  {repeatError}
                </p>
              )}

              <button
                type="button"
                className={styles.repeatButton}
                onClick={repeatedPartly ? () => navigate('/checkout') : repeatOrder}
              >
                {repeatedPartly ? 'Ver mi reserva' : 'Repetir reserva'}
              </button>
              {lastOrder.order_id && lastOrder.public_token && (
                <Link
                  to={getTrackingPath(lastOrder.order_id, lastOrder.public_token)}
                  className={styles.trackingLink}
                >
                  Ver estado de la reserva
                </Link>
              )}
            </section>
          </div>,
          document.body
        )}
    </>
  )
}

export default LastOrderSummary
