import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSetProductsBrand } from '../hooks/useProducts'
import { MAX_BRAND_LENGTH } from '../lib/brands'
import { AlertIcon, CloseIcon } from './icons'
import styles from './StockModal.module.css'

interface BrandModalProps {
  productIds: string[]
  brands: string[]
  onClose: () => void
  /** Recibe la marca como quedó escrita, o null si se quitó. */
  onSaved: (brand: string | null) => void
}

function BrandModal({ productIds, brands, onClose, onSaved }: BrandModalProps) {
  const setProductsBrand = useSetProductsBrand()
  const [brand, setBrand] = useState('')
  const [error, setError] = useState<string | null>(null)
  const busy = setProductsBrand.isPending

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = async (value: string | null) => {
    setError(null)
    try {
      onSaved(await setProductsBrand.mutateAsync({ ids: productIds, brand: value }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
    }
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (brand.trim()) void save(brand)
  }

  return createPortal(
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 id="brand-title" className={styles.title}>
            Marca de {productIds.length === 1 ? '1 producto' : `${productIds.length} productos`}
          </h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className={styles.body}>
          <form className={styles.group} onSubmit={handleSubmit}>
            <label className={styles.label} htmlFor="brand-name">
              Marca
            </label>
            <div className={styles.row}>
              <input
                id="brand-name"
                type="text"
                list="brand-options"
                autoComplete="off"
                autoFocus
                maxLength={MAX_BRAND_LENGTH}
                className={styles.input}
                style={{ flex: 1, minWidth: 0 }}
                value={brand}
                onChange={(event) => setBrand(event.target.value)}
                placeholder="Ej: Quilmes"
                disabled={busy}
              />
              <datalist id="brand-options">
                {brands.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <button
                type="submit"
                className={styles.primary}
                style={{ flex: 'none' }}
                disabled={busy || !brand.trim()}
              >
                {busy ? 'Guardando...' : 'Poner marca'}
              </button>
            </div>
            <span className={styles.hint}>
              Si ya existe escrita de otra forma, queda como estaba. Para corregirla, elegí todos
              sus productos y ponésela de nuevo.
            </span>
          </form>

          {error && (
            <p className={styles.error} role="alert">
              <AlertIcon size={16} />
              {error}
            </p>
          )}

          <button
            type="button"
            className={styles.link}
            onClick={() => void save(null)}
            disabled={busy}
          >
            Quitarles la marca
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default BrandModal
