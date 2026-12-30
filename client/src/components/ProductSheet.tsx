import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { formatPrice, isSoldOut, type ProductType } from '@jaby/shared'
import styles from './ProductSheet.module.css'

interface ProductSheetProps {
  /** Null = el enlace apunta a un producto que ya no está. */
  product: ProductType | null
  showPrice: boolean
  lastUnits: string | null
  /** Compartir y agregar al carrito. */
  children?: ReactNode
  onClose: () => void
}

/** Ficha de un producto, sobre el catálogo. Es lo que abre su enlace directo. */
function ProductSheet({ product, showPrice, lastUnits, children, onClose }: ProductSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)

  // Aparte del resto: que no vuelva a mover el foco cuando cambia onClose
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    sheetRef.current?.focus()
    return () => previousFocus?.focus()
  }, [])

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
              <div className={styles.footer}>
                {showPrice && product.price != null && (
                  <span className={styles.price}>{formatPrice(product.price)}</span>
                )}
                {children}
              </div>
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
