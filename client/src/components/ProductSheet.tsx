import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { formatPrice, isSoldOut, type ProductType } from '@jaby/shared'
import type { StoreFact } from '../home/storeTexts'
import styles from './ProductSheet.module.css'

interface ProductSheetProps {
  /** Null = el enlace apunta a un producto que ya no está. */
  product: ProductType | null
  showPrice: boolean
  lastUnits: string | null
  /** Los del mismo nombre, incluido este. */
  variants: ProductType[]
  related: ProductType[]
  /** Entrega, pago y horario del comercio. */
  facts: StoreFact[]
  /** Compartir y agregar al carrito. */
  children?: ReactNode
  onClose: () => void
}

/** Ficha de un producto, sobre el catálogo. Es lo que abre su enlace directo. */
function ProductSheet({
  product,
  showPrice,
  lastUnits,
  variants,
  related,
  facts,
  children,
  onClose,
}: ProductSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)
  // Para pasar a otro producto sin sumar pasos: cerrar sigue volviendo a donde se estaba
  const { search, state } = useLocation()
  const linkTo = (id: string) => ({
    to: { pathname: `/producto/${id}`, search },
    state,
    replace: true,
  })

  // Va primero, para anotar dónde estaba el foco. Aparte del resto: que no vuelva a mover el foco cuando cambia onClose
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    sheetRef.current?.focus()
    return () => previousFocus?.focus()
  }, [])

  // Otro producto en la misma ficha: arriba de todo y sin perder el foco
  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheet) return
    sheet.scrollTop = 0
    if (!sheet.contains(document.activeElement)) sheet.focus()
  }, [product?.id])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab' || !sheetRef.current) return

      const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])'
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const current = document.activeElement
      const isOutside = !sheetRef.current.contains(current)
      if (event.shiftKey && (current === first || current === sheetRef.current || isOutside)) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && (current === last || isOutside)) {
        event.preventDefault()
        first?.focus()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.addEventListener('keydown', handleKeyDown)
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  return createPortal(
    <div className={styles.overlay} onClick={onClose}>
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Cerrar">
          ×
        </button>

        {product ? (
          <>
            {product.image_url && (
              <div className={styles.imageWrapper}>
                <img src={product.image_url} alt={product.name} className={styles.image} />
              </div>
            )}
            <div className={styles.info}>
              {product.brand && <span className={styles.brand}>{product.brand}</span>}
              <h2 id="product-sheet-title" className={styles.name}>
                {product.name}
              </h2>
              {product.description && <p className={styles.description}>{product.description}</p>}
              {isSoldOut(product) ? (
                <span className={styles.soldOut}>Agotado</span>
              ) : (
                lastUnits && <span className={styles.lastUnits}>{lastUnits}</span>
              )}
              {variants.length > 0 && (
                <nav className={styles.variants} aria-label="Otras opciones">
                  <span className={styles.variantsTitle}>Otras opciones</span>
                  {variants.map((variant) => (
                    <Link
                      key={variant.id}
                      {...linkTo(variant.id)}
                      className={`${styles.variant} ${variant.id === product.id ? styles.variantActive : ''}`}
                      aria-current={variant.id === product.id ? 'true' : undefined}
                    >
                      {variant.description?.trim() || variant.brand || variant.name}
                      {isSoldOut(variant) && ' (agotado)'}
                    </Link>
                  ))}
                </nav>
              )}
            </div>

            {facts.length > 0 && (
              <dl className={styles.facts}>
                {facts.map(({ title, text }) => (
                  <div key={title} className={styles.fact}>
                    <dt>{title}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
            )}

            {related.length > 0 && (
              <section className={styles.related}>
                <h3>También te puede gustar</h3>
                <ul>
                  {related.map((other) => (
                    <li key={other.id}>
                      <Link {...linkTo(other.id)} className={styles.relatedCard}>
                        {other.image_url && <img src={other.image_url} alt="" loading="lazy" />}
                        <span className={styles.relatedName}>{other.name}</span>
                        {other.description && (
                          <span className={styles.relatedDescription}>{other.description}</span>
                        )}
                        {showPrice && other.price != null && (
                          <span className={styles.relatedPrice}>{formatPrice(other.price)}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Precio y agregar, a mano aunque se baje */}
            <div className={styles.footer}>
              {showPrice && product.price != null && (
                <span className={styles.price}>{formatPrice(product.price)}</span>
              )}
              {children}
            </div>
          </>
        ) : (
          <div className={styles.info}>
            <h2 id="product-sheet-title" className={styles.name}>
              Este producto ya no está
            </h2>
            <button type="button" className={styles.catalogButton} onClick={onClose}>
              Ver el catálogo
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export default ProductSheet
