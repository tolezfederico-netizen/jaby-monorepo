import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { OrderModalityType } from '@jaby/shared'
import { useNeedsDocument } from '../hooks/useNeedsDocument'
import { SEARCH_LIMIT, useOrderSearch } from '../hooks/useOrders'
import { getOrderSearchFilter } from '../lib/orderSearch'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import LoadError from './LoadError'
import OrderList from './OrderList'
import OrdersHeader from './OrdersHeader'
import styles from './OrdersView.module.css'

const MODALITIES = [
  { value: null, label: 'Retiro y delivery' },
  { value: 'retiro', label: 'Retiro' },
  { value: 'delivery', label: 'Delivery' },
] as const

const SEARCH_DELAY = 300

/**
 * Lo que comparten las pestañas de Reservas: buscador, filtro de modalidad y resultados. Lo buscado
 * queda en el historial del navegador para volver de una ficha, pero no en la dirección: es un
 * nombre o un teléfono.
 */
function OrdersView({ children }: { children: (modality: OrderModalityType | null) => ReactNode }) {
  const [params, setParams] = useSearchParams()
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const query = (state as { q?: string } | null)?.q ?? ''
  const [text, setText] = useState(query)
  const lastSent = useRef(query)
  const document = useNeedsDocument()

  // Se llegó con otra búsqueda, o se la dejó al tocar una pestaña
  useEffect(() => {
    if (query === lastSent.current) return
    lastSent.current = query
    setText(query)
  }, [query])

  useEffect(() => {
    if (text === query) return
    const timer = window.setTimeout(() => {
      lastSent.current = text
      navigate(
        { pathname, search },
        { replace: true, preventScrollReset: true, state: text.trim() ? { q: text } : null }
      )
    }, SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [text, query, navigate, pathname, search])

  const mod = params.get('mod')
  const modality = mod === 'retiro' ? 'pickup' : mod === 'delivery' ? 'delivery' : null

  const handleModality = (value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set('mod', value)
    else next.delete('mod')
    setParams(next, { replace: true })
  }

  return (
    <>
      <OrdersHeader
        aside={
          <input
            type="search"
            className={`${fields.input} ${styles.search}`}
            placeholder="Nombre, número o teléfono"
            aria-label="Buscar reservas"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        }
      />
      {query.trim() ? (
        <SearchResults text={query} />
      ) : (
        <>
          <div className={`${chips.chips} ${styles.filters}`}>
            {MODALITIES.map(({ value, label }) => (
              <button
                key={label}
                type="button"
                className={chips.chip}
                aria-pressed={value === (modality && mod)}
                onClick={() => handleModality(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {document.isUnknown && (
            <p className={fields.error} role="alert">
              No se pudo revisar qué reservas llevan productos para mayores de 18.
            </p>
          )}
          <div className={styles.content}>{children(modality)}</div>
        </>
      )}
    </>
  )
}

function SearchResults({ text }: { text: string }) {
  const { data, isError, refetch } = useOrderSearch(text)
  if (!getOrderSearchFilter(text)) {
    return <p className={styles.message}>Escribí al menos dos letras, o el número.</p>
  }
  if (!data) {
    return isError ? (
      <LoadError message="No se pudo buscar." onRetry={() => void refetch()} />
    ) : (
      <p className={styles.message} role="status">
        Buscando...
      </p>
    )
  }
  return (
    <>
      <OrderList
        title="En todas las reservas"
        orders={data}
        empty="No hay reservas con ese nombre, número o teléfono."
      />
      {data.length === SEARCH_LIMIT && (
        <p className={styles.message}>Son las {SEARCH_LIMIT} más nuevas. Afiná la búsqueda.</p>
      )}
    </>
  )
}

export default OrdersView
