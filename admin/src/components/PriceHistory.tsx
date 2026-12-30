import { useState } from 'react'
import type { ProductType } from '@jaby/shared'
import {
  MAX_PRICE_CHANGES,
  usePriceChangeItems,
  usePriceChanges,
  useUndoPriceChange,
  type PriceChange,
} from '../hooks/usePriceChanges'
import { useToast } from '../hooks/useToast'
import { formatPercentage, formatPrice } from '../lib/prices'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import Dialog from './Dialog'
import LoadError from './LoadError'
import styles from './PriceHistory.module.css'

const pricesText = (count: number) => (count === 1 ? '1 precio' : `${count} precios`)

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

function PriceHistory({ products }: { products: ProductType[] }) {
  const { data: changes, isError, refetch } = usePriceChanges()
  const [openId, setOpenId] = useState<string | null>(null)

  if (!changes) {
    return isError ? (
      <LoadError message="No se pudo cargar el historial." onRetry={() => void refetch()} />
    ) : (
      <p className={rows.message} role="status">
        Cargando...
      </p>
    )
  }
  if (changes.length === 0) {
    return (
      <p className={rows.message}>
        Todavía no hay cambios por porcentaje ni con la planilla. Los precios que editás de a uno no
        aparecen acá.
      </p>
    )
  }

  return (
    <>
      <ul className={rows.list}>
        {changes.map((change) => {
          const isOpen = change.id === openId
          return (
            <li key={change.id} className={styles.change}>
              <button
                type="button"
                className={styles.summary}
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : change.id)}
              >
                <strong className={change.undone_at ? styles.undone : ''}>
                  {change.percentage === null ? 'Excel' : formatPercentage(change.percentage)}
                </strong>
                <span className={rows.main}>
                  {change.scope}
                  <span className={styles.data}>
                    {formatDate(change.created_at)}, {pricesText(change.product_count)}
                  </span>
                </span>
                {change.undone_at && <span className={tags.tag}>Deshecho</span>}
              </button>
              {isOpen && <ChangeDetail change={change} products={products} />}
            </li>
          )
        })}
      </ul>
      {changes.length === MAX_PRICE_CHANGES && (
        <p className={rows.message}>Se muestran los últimos {MAX_PRICE_CHANGES} cambios.</p>
      )}
    </>
  )
}

function ChangeDetail({ change, products }: { change: PriceChange; products: ProductType[] }) {
  const { data: items, isError } = usePriceChangeItems(change.id)
  const undo = useUndoPriceChange()
  const showToast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (isError) return <p className={styles.detail}>No se pudo cargar el detalle.</p>
  if (!items) return <p className={styles.detail}>Cargando...</p>

  const byId = new Map(products.map((product) => [product.id, product]))
  const lines = items
    .flatMap((item) => {
      const product = byId.get(item.product_id)
      if (!product) return []
      const { name, description, price } = product
      return [{ ...item, name, description, current: price ?? null }]
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  // Misma regla que undo_price_change: vuelve solo lo que sigue como lo dejó el cambio
  const restorable = lines.filter((line) => line.current === line.new_price).length
  const kept = change.product_count - restorable

  const handleUndo = async () => {
    setConfirming(false)
    setError(null)
    try {
      const count = await undo.mutateAsync({ id: change.id, expected: restorable })
      showToast(
        `${count === 1 ? 'Volvió 1 precio' : `Volvieron ${count} precios`} al valor de antes.`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo deshacer. Intentá de nuevo.')
    }
  }

  return (
    <div className={styles.detail}>
      <ul className={styles.lines}>
        {lines.map((line) => (
          <li key={line.product_id}>
            <span className={rows.main}>
              {line.name} <span className={rows.soft}>{line.description}</span>
            </span>
            <span className={styles.prices}>
              {formatPrice(line.old_price)} → <strong>{formatPrice(line.new_price)}</strong>
              {!change.undone_at && line.current !== line.new_price && (
                <span className={styles.data}>
                  Ahora: {line.current === null ? 'sin precio' : formatPrice(line.current)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      {change.undone_at ? (
        <p className={rows.soft}>
          Deshecho el {formatDate(change.undone_at)}: {pricesText(change.restored_count ?? 0)}{' '}
          {change.restored_count === 1 ? 'volvió' : 'volvieron'} al valor anterior.
        </p>
      ) : (
        <>
          {kept > 0 && (
            <p className={rows.soft}>
              {restorable === 0
                ? 'No hay nada para deshacer: estos precios se cambiaron después. Si fue con otro cambio de esta lista, deshacé primero ese.'
                : kept === 1
                  ? '1 precio no vuelve: se cambió o se eliminó después.'
                  : `${kept} precios no vuelven: se cambiaron o se eliminaron después.`}
            </p>
          )}
          {restorable > 0 && (
            <button
              type="button"
              className={buttons.button}
              onClick={() => setConfirming(true)}
              disabled={undo.isPending}
            >
              {undo.isPending ? 'Deshaciendo...' : 'Deshacer'}
            </button>
          )}
        </>
      )}

      {error && (
        <p className={fields.error} role="alert">
          {error}
        </p>
      )}

      {confirming && (
        <Dialog
          title="Deshacer cambio de precios"
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button type="button" className={buttons.button} onClick={() => setConfirming(false)}>
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.primary}`}
                onClick={() => void handleUndo()}
              >
                Deshacer
              </button>
            </>
          }
        >
          <p>
            {pricesText(restorable)} de "{change.scope}" {restorable === 1 ? 'vuelve' : 'vuelven'}{' '}
            al valor de antes. Las reservas ya hechas no cambian.
          </p>
        </Dialog>
      )}
    </div>
  )
}

export default PriceHistory
