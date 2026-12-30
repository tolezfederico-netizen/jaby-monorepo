import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { CategoryType, ProductType } from '@jaby/shared'
import LoadError from '../components/LoadError'
import PricesHeader from '../components/PricesHeader'
import { useCategories } from '../hooks/useCategories'
import { useListParams } from '../hooks/useListParams'
import { useChangePrices } from '../hooks/usePriceChanges'
import { useProducts } from '../hooks/useProducts'
import { useToast } from '../hooks/useToast'
import { useUnsavedWarning } from '../hooks/useUnsavedWarning'
import { getBrands } from '../lib/brands'
import {
  formatPrice,
  getAdjustedPrice,
  MAX_DECREASE,
  MAX_INCREASE,
  parsePercentage,
  ROUNDINGS,
} from '../lib/prices'
import bar from '../styles/bottomBar.module.css'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import styles from './PricesPage.module.css'

const productsText = (count: number) => (count === 1 ? '1 producto' : `${count} productos`)

function PricesPage() {
  const { data: products, isError, refetch } = useProducts()
  const { data: categories } = useCategories()
  const queryClient = useQueryClient()

  // La lista puede tener varios minutos
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
  }, [queryClient])

  return (
    <>
      <PricesHeader />
      {products ? (
        <ChangeForm products={products} categories={categories ?? []} />
      ) : isError ? (
        <LoadError message="No se pudieron cargar los productos." onRetry={() => void refetch()} />
      ) : (
        <p className={rows.message} role="status">
          Cargando productos...
        </p>
      )}
    </>
  )
}

interface ChangeFormProps {
  products: ProductType[]
  categories: CategoryType[]
}

function ChangeForm({ products, categories }: ChangeFormProps) {
  const navigate = useNavigate()
  const showToast = useToast()
  const changePrices = useChangePrices()
  const { params, set } = useListParams()
  // Los elegidos en Productos; sin ellos se elige por marca o categoría
  const ids = (useLocation().state as { ids?: string[] } | null)?.ids
  const chosenIds = ids ? new Set(ids) : null

  const brands = getBrands(products)
  const brandParam = params.get('marca') ?? ''
  const brand = brands.includes(brandParam) ? brandParam : ''
  const categoryId = categories.find(({ id }) => id === params.get('cat'))?.id ?? ''

  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set())
  const [isIncrease, setIsIncrease] = useState(true)
  const [text, setText] = useState('')
  const [rounding, setRounding] = useState(10)
  const [error, setError] = useState<string | null>(null)
  const [isApplied, setIsApplied] = useState(false)
  const { dialog } = useUnsavedWarning(text !== '' || excludedIds.size > 0)

  // En un efecto: recién acá el aviso de cambios sin guardar sabe que ya no hay nada escrito
  useEffect(() => {
    if (isApplied) navigate('/precios/historial')
  }, [isApplied, navigate])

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
    setExcludedIds(new Set())
    setError(null)
    update()
  }

  const toggle = (id: string) => {
    const next = new Set(excludedIds)
    if (!next.delete(id)) next.add(id)
    setExcludedIds(next)
  }

  const handleSubmit = async (event: FormEvent) => {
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
      showToast(count === 1 ? 'Cambió 1 precio.' : `Cambiaron ${count} precios.`)
      setText('')
      setExcludedIds(new Set())
      setIsApplied(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <fieldset className={styles.form} disabled={changePrices.isPending}>
          <div className={styles.controls}>
            {chosenIds ? (
              <div className={styles.chosen}>
                <strong>{scope}</strong>
                <button
                  type="button"
                  className={buttons.button}
                  onClick={() => changeScope(() => navigate('/precios', { replace: true }))}
                >
                  Elegir por marca o categoría
                </button>
              </div>
            ) : (
              <>
                <label className={fields.field}>
                  <span className={fields.label}>Marca</span>
                  <select
                    className={fields.input}
                    value={brand}
                    onChange={(event) => changeScope(() => set({ marca: event.target.value }))}
                  >
                    <option value="">Cualquiera</option>
                    {brands.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={fields.field}>
                  <span className={fields.label}>Categoría</span>
                  <select
                    className={fields.input}
                    value={categoryId}
                    onChange={(event) => changeScope(() => set({ cat: event.target.value }))}
                  >
                    <option value="">Cualquiera</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <div className={fields.field}>
              <label className={fields.label} htmlFor="price-percentage">
                Porcentaje
              </label>
              <div className={styles.percentage}>
                <div className={chips.chips} role="group" aria-label="Subir o bajar">
                  {[true, false].map((option) => (
                    <button
                      key={String(option)}
                      type="button"
                      className={chips.chip}
                      aria-pressed={isIncrease === option}
                      onClick={() => setIsIncrease(option)}
                    >
                      {option ? 'Subir' : 'Bajar'}
                    </button>
                  ))}
                </div>
                <input
                  id="price-percentage"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  className={`${fields.input} ${styles.number}`}
                  aria-invalid={isOverLimit || (text !== '' && value === null) || undefined}
                  value={text}
                  onChange={(event) =>
                    setText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 6))
                  }
                  placeholder="10"
                />
                <span aria-hidden="true">%</span>
              </div>
              {isOverLimit && <span className={fields.error}>Se puede hasta {limit}%.</span>}
              {text !== '' && value === null && (
                <span className={fields.error}>
                  Escribí un número mayor que 0, con hasta dos decimales.
                </span>
              )}
            </div>

            <div className={fields.field} role="group" aria-label="Redondear a">
              <span className={fields.label}>Redondear a</span>
              <div className={chips.chips}>
                {ROUNDINGS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={chips.chip}
                    aria-pressed={rounding === option}
                    onClick={() => setRounding(option)}
                  >
                    ${option}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!hasScope ? (
            <p className={rows.message}>
              Elegí una marca, una categoría o las dos. Para cambiar productos sueltos, tildalos en
              Productos.
            </p>
          ) : candidates.length === 0 ? (
            <p className={rows.message}>Ahí no hay productos con precio.</p>
          ) : (
            <section className={styles.preview}>
              <h2>
                {percentage === null
                  ? productsText(candidates.length)
                  : `Cambian ${changing} de ${productsText(candidates.length)}`}
              </h2>
              <p className={rows.soft}>
                Destildá los que no aumentaron. Van también los pausados.
                {withoutPrice > 0 &&
                  ` ${productsText(withoutPrice)} sin precio no ${withoutPrice === 1 ? 'aparece' : 'aparecen'}.`}
              </p>
              <ul className={rows.list}>
                {candidates.map(({ id, name, description, price }) => {
                  const isIncluded = !excludedIds.has(id)
                  const next = getNext(price)
                  return (
                    <li key={id}>
                      <label className={`${rows.row} ${styles.item}`}>
                        <input type="checkbox" checked={isIncluded} onChange={() => toggle(id)} />
                        <span className={`${rows.main} ${isIncluded ? '' : styles.excluded}`}>
                          {name} <span className={rows.soft}>{description}</span>
                        </span>
                        <span className={styles.price}>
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
            </section>
          )}

          {hasZero && (
            <p className={fields.error} role="alert">
              Algún precio quedaría en $0. Bajá menos o usá un redondeo más chico.
            </p>
          )}
          {error && (
            <p className={fields.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>

        {candidates.length > 0 && (
          <div className={bar.bar}>
            <div className={bar.text}>
              <small>Se puede deshacer. Las reservas ya hechas no cambian.</small>
            </div>
            <div className={bar.buttons}>
              <button
                type="submit"
                className={`${buttons.button} ${buttons.primary}`}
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
          </div>
        )}
      </form>
      {/* Fuera del formulario: sus botones lo enviarían */}
      {dialog}
    </>
  )
}

export default PricesPage
