import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { isSoldOut, searchProducts, type ProductType } from '@jaby/shared'
import LoadError from '../components/LoadError'
import StockHeader from '../components/StockHeader'
import Switch from '../components/Switch'
import { useCategories } from '../hooks/useCategories'
import { useListParams } from '../hooks/useListParams'
import { useLiveProducts, useSaveProduct } from '../hooks/useProducts'
import {
  RejectedError,
  useReservedUnits,
  useSaveStockLoad,
  useUndoStockLoad,
} from '../hooks/useStock'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import { useUnsavedWarning } from '../hooks/useUnsavedWarning'
import { onlyDigits } from '../lib/productForm'
import { isRunningLow } from '../lib/productList'
import {
  getLoadItems,
  getStockFilter,
  matchesStockFilter,
  STOCK_FILTERS,
  STOCK_TASKS,
  type Quantity,
  type StockTask,
} from '../lib/stock'
import bar from '../styles/bottomBar.module.css'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import notices from '../styles/notices.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import styles from './StockPage.module.css'

/** Qué hay y qué no, y la carga de varias cantidades juntas. */
function StockPage() {
  const { params, set, text, setText } = useListParams()
  const { data: products, isError, refetch } = useLiveProducts()
  const { data: categories } = useCategories()
  const { data: config } = useStoreConfig()
  const threshold = config?.low_stock_threshold ?? 0
  const saveProduct = useSaveProduct()
  const saveLoad = useSaveStockLoad()
  const undoLoad = useUndoStockLoad()
  const showToast = useToast()

  // Propia, y no solo en la dirección: lo escrito para una tarea no puede guardarse como otra
  const [taskKey, setTaskKey] = useState<StockTask | null>(
    () => STOCK_TASKS.find(({ slug }) => slug === params.get('tarea'))?.key ?? null
  )
  const task = STOCK_TASKS.find(({ key }) => key === taskKey)
  const [quantities, setQuantities] = useState<Record<string, Quantity>>({})
  const loadId = useRef(crypto.randomUUID())
  const [failure, setFailure] = useState<{ message: string; isUncertain: boolean } | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const { data: reserved = {} } = useReservedUnits(taskKey === 'count')

  const { ask, dialog } = useUnsavedWarning(
    Object.values(quantities).some((quantity) => quantity.text !== '')
  )

  useEffect(() => {
    if (!focusId) return
    list.current?.querySelector<HTMLElement>(`[data-quantity="${focusId}"]`)?.focus()
    setFocusId(null)
  }, [focusId])

  const clear = () => {
    setQuantities({})
    setFailure(null)
    loadId.current = crypto.randomUUID()
  }

  const changeTask = (next: StockTask | null, focus: string | null = null) =>
    ask(() => {
      clear()
      setTaskKey(next)
      setFocusId(focus)
      set({ tarea: STOCK_TASKS.find(({ key }) => key === next)?.slug ?? null })
    })

  const setMark = async (product: ProductType, isOut: boolean, canUndo = true) => {
    try {
      await saveProduct.mutateAsync({ id: product.id, changes: { is_out_of_stock: isOut } })
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
      return
    }
    showToast(
      isOut ? `${product.name}: no hay. La tienda lo muestra agotado.` : `${product.name}: hay.`,
      canUndo
        ? { action: { label: 'Deshacer', onClick: () => void setMark(product, !isOut, false) } }
        : undefined
    )
  }

  const handleSwitch = (product: ProductType) => {
    if (product.stock !== 0) {
      void setMark(product, !product.is_out_of_stock)
      return
    }
    // Con la cuenta en 0, "hay" sin una cantidad no dice nada
    if (taskKey === 'count') setFocusId(product.id)
    else changeTask('count', product.id)
    showToast(`Figura en 0. Escribí cuántas hay de ${product.name}.`)
  }

  const undo = async (id: string) => {
    try {
      await undoLoad.mutateAsync(id)
      showToast('Se deshizo la carga.')
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
    }
  }

  const items = taskKey ? getLoadItems(quantities, taskKey) : []

  const handleSave = async () => {
    if (!task || items.length === 0 || saveLoad.isPending) return
    const id = loadId.current
    setFailure(null)
    let count: number
    try {
      count = await saveLoad.mutateAsync({ id, task: task.key, items })
    } catch (error) {
      setFailure(
        error instanceof RejectedError
          ? { message: error.message, isUncertain: false }
          : {
              message: 'No sabemos si se guardó. Probá de nuevo: no se carga dos veces.',
              isUncertain: true,
            }
      )
      return
    }
    clear()
    showToast(
      `${task.label}: ${count === 1 ? '1 producto guardado' : `${count} productos guardados`}.`,
      { action: { label: 'Deshacer', onClick: () => void undo(id) } }
    )
  }

  // Enter pasa al que sigue: guardar es con el botón
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const inputs = [...(list.current?.querySelectorAll<HTMLElement>('[data-quantity]') ?? [])]
    inputs[inputs.indexOf(event.currentTarget) + 1]?.focus()
  }

  const filter = getStockFilter(params.get('filter'))
  const forSale = (products ?? []).filter((product) => product.is_active)
  // Buscando aparecen también los pausados: les puede llegar mercadería
  const visible = searchProducts(text.trim() ? (products ?? []) : forSale, text).filter((product) =>
    matchesStockFilter(product, filter, threshold)
  )
  const soldOut = forSale.filter(isSoldOut).length
  const hidden = items.filter(({ id }) => !visible.some((product) => product.id === id)).length
  const units = items.reduce((total, { quantity }) => total + quantity, 0)
  // Mientras no se sabe si se guardó, se reintenta lo mismo
  const isLocked = saveLoad.isPending || !!failure?.isUncertain

  return (
    <>
      <StockHeader
        summary={
          !products
            ? ' '
            : soldOut === 0
              ? 'Hay de todo'
              : soldOut === 1
                ? 'No hay de 1 producto'
                : `No hay de ${soldOut} productos`
        }
        aside={
          <input
            type="search"
            className={`${fields.input} ${rows.search}`}
            placeholder="Buscar producto"
            aria-label="Buscar producto"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        }
      />

      <div className={rows.filters}>
        <div className={styles.tasks}>
          {STOCK_TASKS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`${buttons.button} ${key === taskKey ? buttons.dark : ''}`}
              aria-pressed={key === taskKey}
              onClick={() => changeTask(key === taskKey ? null : key)}
              disabled={isLocked}
            >
              {label}
            </button>
          ))}
        </div>
        {task && (
          <p className={notices.notice}>{task.help} Escribí las cantidades y guardá todo junto.</p>
        )}
        <div className={chips.chips}>
          {STOCK_FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={chips.chip}
              aria-pressed={key === filter}
              onClick={() => set({ filter: key === 'all' ? null : key })}
            >
              {label}
              {products &&
                ` ${forSale.filter((product) => matchesStockFilter(product, key, threshold)).length}`}
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <LoadError
          message={products ? 'No se pudo actualizar el stock.' : 'No se pudieron cargar.'}
          onRetry={() => void refetch()}
        />
      )}
      {!products ? (
        !isError && (
          <p className={rows.message} role="status">
            Cargando productos...
          </p>
        )
      ) : visible.length === 0 ? (
        <p className={rows.message}>
          {text.trim()
            ? 'No hay productos con esa búsqueda.'
            : forSale.length === 0
              ? 'Todavía no hay productos en la tienda.'
              : 'No hay productos con este filtro.'}
        </p>
      ) : (
        <>
          <div className={`${rows.head} ${styles.columns}`} aria-hidden="true">
            <span>Producto</span>
            <span>Cantidad</span>
            <span>En la tienda</span>
            <span>{task?.column}</span>
          </div>
          <ul ref={list} className={rows.list}>
            {visible.map((product) => {
              const { id, name, description, stock } = product
              const isOut = isSoldOut(product)
              return (
                <li key={id} className={`${rows.row} ${styles.columns}`}>
                  <div className={rows.main}>
                    <strong>{name}</strong> <span className={rows.soft}>{description}</span>
                    <div className={rows.marks}>
                      <span className={rows.soft}>
                        {categories?.find((category) => category.id === product.category_id)?.name}
                      </span>
                      {!product.is_active && (
                        <span className={`${tags.tag} ${tags.outline}`}>Pausado</span>
                      )}
                    </div>
                  </div>
                  <div className={styles.quantity}>
                    {stock == null ? (
                      <span className={rows.soft}>No se cuenta</span>
                    ) : (
                      <span className={rows.marks}>
                        <strong>{stock}</strong>
                        {isRunningLow(product, threshold) && (
                          <span className={`${tags.tag} ${tags.attention}`}>Queda poco</span>
                        )}
                      </span>
                    )}
                    {taskKey === 'count' && reserved[id] > 0 && (
                      <span className={rows.soft}>
                        {reserved[id] === 1 ? '1 reservada' : `${reserved[id]} reservadas`}
                      </span>
                    )}
                  </div>
                  <Switch
                    isOn={!isOut}
                    text={!isOut ? 'Hay' : stock ? 'No hay, a mano' : 'No hay'}
                    label={`Hay ${name}`}
                    disabled={isLocked || saveProduct.isPending}
                    onChange={() => handleSwitch(product)}
                  />
                  {task && (
                    <div className={styles.load}>
                      {stock == null && task.key !== 'count' ? (
                        <button
                          type="button"
                          className={styles.countFirst}
                          aria-label={`Primero contá ${name}`}
                          onClick={() => changeTask('count', id)}
                          disabled={isLocked}
                        >
                          Primero contalo
                        </button>
                      ) : (
                        <input
                          data-quantity={id}
                          inputMode="numeric"
                          autoComplete="off"
                          className={fields.input}
                          aria-label={`${task.column}: ${name}`}
                          value={quantities[id]?.text ?? ''}
                          onChange={(event) => {
                            const next = onlyDigits(event.target.value)
                            setQuantities((prev) => ({
                              ...prev,
                              [id]: { text: next, seen: stock ?? null },
                            }))
                          }}
                          onKeyDown={handleKeyDown}
                          disabled={isLocked}
                        />
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      {task && items.length > 0 && (
        <div className={bar.bar}>
          <div className={bar.text}>
            <strong>{items.length === 1 ? '1 producto' : `${items.length} productos`}</strong>,{' '}
            {units === 1 ? '1 unidad' : `${units} unidades`}
            {hidden > 0 && (
              <small>
                {' '}
                ({hidden === 1 ? '1 no se ve' : `${hidden} no se ven`} con estos filtros)
              </small>
            )}
            {failure && (
              <p className={fields.error} role="alert">
                {failure.message}
              </p>
            )}
          </div>
          <div className={bar.buttons}>
            <button type="button" className={buttons.button} onClick={clear} disabled={isLocked}>
              Vaciar
            </button>
            <button
              type="button"
              className={`${buttons.button} ${buttons.primary}`}
              onClick={() => void handleSave()}
              disabled={saveLoad.isPending}
            >
              {saveLoad.isPending
                ? 'Guardando...'
                : failure?.isUncertain
                  ? 'Probar de nuevo'
                  : 'Guardar'}
            </button>
          </div>
        </div>
      )}
      {dialog}
    </>
  )
}

export default StockPage
