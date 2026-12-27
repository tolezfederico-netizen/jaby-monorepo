import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { CategoryType, ProductType } from '@jaby/shared'
import { useChangePrices } from '../hooks/usePriceChanges'
import { getBrands } from '../lib/brands'
import {
  formatPrice,
  getAdjustedPrice,
  MAX_DECREASE,
  MAX_INCREASE,
  parsePercentage,
  ROUNDINGS,
} from '../lib/prices'
import { AlertIcon, CheckCircleIcon, CloseIcon } from './icons'
import PriceHistory from './PriceHistory'
import base from './StockModal.module.css'
import styles from './PriceModal.module.css'

interface PriceModalProps {
  products: ProductType[]
  categories: CategoryType[]
  /** Los elegidos a mano, o null para elegir por marca o categoría. */
  selectedIds: Set<string> | null
  initialBrand: string
  initialCategoryId: string
  onApplied: () => void
  onClose: () => void
}

const productsText = (count: number) => (count === 1 ? '1 producto' : `${count} productos`)

function PriceModal({
  products,
  categories,
  selectedIds,
  initialBrand,
  initialCategoryId,
  onApplied,
  onClose,
}: PriceModalProps) {
  const queryClient = useQueryClient()
  const changePrices = useChangePrices()

  const [tab, setTab] = useState<'change' | 'history'>('change')
  // Copia propia: al aplicar, la página cierra la selección y esta ventana sigue abierta
  const [chosenIds, setChosenIds] = useState(selectedIds)
  const [brand, setBrand] = useState(initialBrand)
  const [categoryId, setCategoryId] = useState(initialCategoryId)
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set())
  const [isIncrease, setIsIncrease] = useState(true)
  const [text, setText] = useState('')
  const [rounding, setRounding] = useState(10)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // La lista puede tener varios minutos
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
  }, [queryClient])

  // Sin marca ni categoría no hay nada elegido: nunca es "todo el catálogo"
  const hasScope = chosenIds !== null || brand !== '' || categoryId !== ''
  const inScope = !hasScope
    ? []
    : products.filter((product) =>
        chosenIds
          ? chosenIds.has(product.id)
          : (brand === '' || product.brand === brand) &&
            (categoryId === '' || product.category_id === categoryId)
      )
  const candidates = inScope.flatMap(({ id, name, description, price }) =>
    price ? [{ id, name, description, price }] : []
  )
  const withoutPrice = inScope.length - candidates.length
  const included = candidates.filter((product) => !excludedIds.has(product.id))

  const value = parsePercentage(text)
  const limit = isIncrease ? MAX_INCREASE : MAX_DECREASE
  const isOverLimit = value !== null && value > limit
  const percentage = value === null || isOverLimit ? null : isIncrease ? value : -value
  const getNext = (price: number) =>
    percentage === null ? price : getAdjustedPrice(price, percentage, rounding)
  const changing = included.filter(({ price }) => getNext(price) !== price).length
  const hasZero = included.some(({ price }) => getNext(price) <= 0)

  const categoryName = categories.find((category) => category.id === categoryId)?.name ?? ''
  const scope = chosenIds
    ? inScope.length === 1
      ? '1 producto elegido'
      : `${inScope.length} productos elegidos`
    : brand && categoryName
      ? `${brand} en ${categoryName}`
      : brand || categoryName

  const changeScope = (update: () => void) => {
    update()
    setExcludedIds(new Set())
    setError(null)
  }

  const toggle = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const openTab = (next: 'change' | 'history') => {
    setTab(next)
    setMessage(null)
    setError(null)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (percentage === null || changing === 0 || hasZero || changePrices.isPending) return
    setError(null)
    try {
      const count = await changePrices.mutateAsync({
        items: included.map(({ id, price }) => ({ id, price })),
        percentage,
        rounding,
        scope,
      })
      openTab('history')
      setMessage(`Listo: ${count === 1 ? 'cambió 1 precio' : `cambiaron ${count} precios`}.`)
      setText('')
      setExcludedIds(new Set())
      setChosenIds(null)
      onApplied()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
    }
  }

  return createPortal(
    <div className={base.overlay} onClick={onClose}>
      <div
        className={`${base.modal} ${styles.modal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="price-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={base.header}>
          <h2 id="price-title" className={base.title}>
            Precios
          </h2>
          <button type="button" className={base.close} onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className={styles.tabs}>
          {(['change', 'history'] as const).map((key) => (
            <button
              key={key}
              type="button"
              className={tab === key ? styles.tabActive : ''}
              aria-pressed={tab === key}
              onClick={() => openTab(key)}
              disabled={changePrices.isPending}
            >
              {key === 'change' ? 'Subir o bajar' : 'Historial'}
            </button>
          ))}
        </div>

        {tab === 'history' ? (
          <div className={base.body}>
            {message && (
              <p className={base.success} role="status">
                <CheckCircleIcon size={16} />
                {message}
              </p>
            )}
            <PriceHistory
              products={products}
              onUndone={(count) =>
                setMessage(
                  `Listo: ${count === 1 ? 'volvió 1 precio' : `volvieron ${count} precios`} al valor de antes.`
                )
              }
            />
          </div>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={base.body}>
              {chosenIds ? (
                <p className={base.text}>{scope}.</p>
              ) : (
                <div className={styles.scopeRow}>
                  <label className={base.group}>
                    <span className={base.label}>Marca</span>
                    <select
                      className={styles.select}
                      value={brand}
                      onChange={(event) => changeScope(() => setBrand(event.target.value))}
                    >
                      <option value="">Cualquiera</option>
                      {getBrands(products).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={base.group}>
                    <span className={base.label}>Categoría</span>
                    <select
                      className={styles.select}
                      value={categoryId}
                      onChange={(event) => changeScope(() => setCategoryId(event.target.value))}
                    >
                      <option value="">Cualquiera</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className={base.group}>
                <label className={base.label} htmlFor="price-percentage">
                  Porcentaje
                </label>
                <div className={base.row}>
                  <div className={styles.options} role="group" aria-label="Subir o bajar">
                    <button
                      type="button"
                      className={isIncrease ? styles.optionActive : ''}
                      aria-pressed={isIncrease}
                      onClick={() => setIsIncrease(true)}
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      className={isIncrease ? '' : styles.optionActive}
                      aria-pressed={!isIncrease}
                      onClick={() => setIsIncrease(false)}
                    >
                      Bajar
                    </button>
                  </div>
                  <input
                    id="price-percentage"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className={base.input}
                    value={text}
                    onChange={(event) =>
                      setText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))
                    }
                    placeholder="10"
                  />
                  <span className={styles.symbol}>%</span>
                </div>
                {isOverLimit && <span className={styles.fieldError}>Se puede hasta {limit}%.</span>}
                {text !== '' && value === null && (
                  <span className={styles.fieldError}>
                    Escribí un número mayor que 0, con hasta dos decimales.
                  </span>
                )}
              </div>

              <div className={base.group}>
                <span className={base.label}>Redondear a múltiplos de</span>
                <div className={styles.options} role="group" aria-label="Redondeo">
                  {ROUNDINGS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={rounding === option ? styles.optionActive : ''}
                      aria-pressed={rounding === option}
                      onClick={() => setRounding(option)}
                    >
                      ${option}
                    </button>
                  ))}
                </div>
              </div>

              {!hasScope ? (
                <p className={base.text}>
                  Elegí una marca, una categoría o las dos. Para cambiar productos sueltos, usá
                  &quot;Seleccionar&quot; en la lista.
                </p>
              ) : candidates.length === 0 ? (
                <p className={base.text}>Ahí no hay productos con precio.</p>
              ) : (
                <div className={base.group}>
                  <span className={base.label}>
                    {percentage === null
                      ? productsText(candidates.length)
                      : `Cambian ${changing} de ${productsText(candidates.length)}`}
                  </span>
                  <span className={base.hint}>
                    Destildá los que no aumentaron. Van también los pausados.
                    {withoutPrice > 0 &&
                      ` ${productsText(withoutPrice)} sin precio no ${withoutPrice === 1 ? 'aparece' : 'aparecen'}.`}
                  </span>
                  <ul className={styles.items}>
                    {candidates.map(({ id, name, description, price }) => {
                      const isIncluded = !excludedIds.has(id)
                      const next = getNext(price)
                      return (
                        <li key={id}>
                          <label
                            className={`${styles.item} ${isIncluded ? '' : styles.itemExcluded}`}
                          >
                            <input
                              type="checkbox"
                              checked={isIncluded}
                              onChange={() => toggle(id)}
                            />
                            <span className={styles.itemName}>
                              {name}
                              {description && <small>{description}</small>}
                            </span>
                            <span className={styles.itemPrice}>
                              {formatPrice(price)}
                              {isIncluded &&
                                percentage !== null &&
                                (next === price ? (
                                  <small>Queda igual</small>
                                ) : (
                                  <>
                                    {' → '}
                                    <strong>{formatPrice(next)}</strong>
                                  </>
                                ))}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {hasZero && (
                <p className={base.error}>
                  <AlertIcon size={16} />
                  Algún precio quedaría en $0. Bajá menos o usá un redondeo más chico.
                </p>
              )}
              {error && (
                <p className={base.error} role="alert">
                  <AlertIcon size={16} />
                  {error}
                </p>
              )}
            </div>

            <div className={styles.footer}>
              <span className={base.hint}>
                Se puede deshacer. Las reservas ya hechas no cambian.
              </span>
              <button
                type="submit"
                className={base.primary}
                disabled={
                  percentage === null || changing === 0 || hasZero || changePrices.isPending
                }
              >
                {changePrices.isPending
                  ? 'Guardando...'
                  : percentage === null || changing === 0
                    ? 'Cambiar precios'
                    : `${isIncrease ? 'Subir' : 'Bajar'} ${changing === 1 ? '1 precio' : `${changing} precios`}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  )
}

export default PriceModal
