import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ProductType } from '@jaby/shared'
import {
  MAX_PRICE_CHANGES,
  usePriceChangeItems,
  usePriceChanges,
  useUndoPriceChange,
  type PriceChange,
} from '../hooks/usePriceChanges'
import { formatPercentage, formatPrice } from '../lib/prices'
import ConfirmModal from './ConfirmModal'
import { AlertIcon } from './icons'
import base from './StockModal.module.css'
import styles from './PriceModal.module.css'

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

interface PriceHistoryProps {
  products: ProductType[]
  onUndone: (restored: number) => void
}

function PriceHistory({ products, onUndone }: PriceHistoryProps) {
  const { data: changes, isError } = usePriceChanges()
  const [openId, setOpenId] = useState<string | null>(null)

  if (isError) return <p className={base.text}>No se pudo cargar el historial.</p>
  if (!changes) return <p className={base.text}>Cargando...</p>
  if (changes.length === 0) {
    return (
      <p className={base.text}>
        Todavía no hay cambios por porcentaje ni con la planilla. Los precios que editás de a uno no
        aparecen acá.
      </p>
    )
  }

  return (
    <>
      <ul className={styles.changes}>
        {changes.map((change) => {
          const isOpen = change.id === openId
          return (
            <li key={change.id} className={styles.change}>
              <button
                type="button"
                className={styles.changeSummary}
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : change.id)}
              >
                <strong className={change.undone_at ? styles.undone : ''}>
                  {change.percentage === null ? 'Excel' : formatPercentage(change.percentage)}
                </strong>
                <span className={styles.changeData}>
                  {change.scope}
                  <small>
                    {formatDate(change.created_at)} · {pricesText(change.product_count)}
                  </small>
                </span>
                {change.undone_at && <span className={styles.undoneTag}>Deshecho</span>}
              </button>
              {isOpen && <ChangeDetail change={change} products={products} onUndone={onUndone} />}
            </li>
          )
        })}
      </ul>
      {changes.length === MAX_PRICE_CHANGES && (
        <p className={base.hint}>Se muestran los últimos {MAX_PRICE_CHANGES} cambios.</p>
      )}
    </>
  )
}

interface ChangeDetailProps extends PriceHistoryProps {
  change: PriceChange
}

function ChangeDetail({ change, products, onUndone }: ChangeDetailProps) {
  const { data: items, isError } = usePriceChangeItems(change.id)
  const undo = useUndoPriceChange()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (isError) return <p className={styles.changeDetail}>No se pudo cargar el detalle.</p>
  if (!items) return <p className={styles.changeDetail}>Cargando...</p>

  const byId = new Map(products.map((product) => [product.id, product]))
  const rows = items
    .flatMap((item) => {
      const product = byId.get(item.product_id)
      if (!product) return []
      const { name, description, price } = product
      return [{ ...item, name, description, current: price ?? null }]
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  // Misma regla que undo_price_change: vuelve solo lo que sigue como lo dejó el cambio
  const restorable = rows.filter((row) => row.current === row.new_price).length
  const kept = change.product_count - restorable

  const handleUndo = async () => {
    setConfirming(false)
    setError(null)
    try {
      onUndone(await undo.mutateAsync({ id: change.id, expected: restorable }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo deshacer. Intentá de nuevo.')
    }
  }

  return (
    <div className={styles.changeDetail}>
      <ul className={styles.items}>
        {rows.map((row) => (
          <li key={row.product_id} className={styles.item}>
            <span className={styles.itemName}>
              {row.name}
              {row.description && <small>{row.description}</small>}
            </span>
            <span className={styles.itemPrice}>
              {formatPrice(row.old_price)} → <strong>{formatPrice(row.new_price)}</strong>
              {!change.undone_at && row.current !== row.new_price && (
                <small>
                  Ahora: {row.current === null ? 'sin precio' : formatPrice(row.current)}
                </small>
              )}
            </span>
          </li>
        ))}
      </ul>

      {change.undone_at ? (
        <p className={base.hint}>
          Deshecho el {formatDate(change.undone_at)}: {pricesText(change.restored_count ?? 0)}{' '}
          {change.restored_count === 1 ? 'volvió' : 'volvieron'} al valor anterior.
        </p>
      ) : (
        <>
          {kept > 0 && (
            <p className={base.hint}>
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
              className={base.secondary}
              onClick={() => setConfirming(true)}
              disabled={undo.isPending}
            >
              {undo.isPending ? 'Deshaciendo...' : 'Deshacer'}
            </button>
          )}
        </>
      )}

      {error && (
        <p className={base.error} role="alert">
          <AlertIcon size={16} />
          {error}
        </p>
      )}

      {confirming &&
        createPortal(
          <ConfirmModal
            title="Deshacer cambio de precios"
            message={`${pricesText(restorable)} de "${change.scope}" ${restorable === 1 ? 'vuelve' : 'vuelven'} al valor de antes. Las reservas ya hechas no cambian.`}
            confirmLabel="Deshacer"
            onConfirm={() => void handleUndo()}
            onCancel={() => setConfirming(false)}
          />,
          document.body
        )}
    </div>
  )
}

export default PriceHistory
