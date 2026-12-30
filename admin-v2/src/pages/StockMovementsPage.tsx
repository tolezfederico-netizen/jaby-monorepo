import { Link, useSearchParams } from 'react-router-dom'
import LoadError from '../components/LoadError'
import StockHeader from '../components/StockHeader'
import { useNow } from '../hooks/useNow'
import { useAllProducts } from '../hooks/useProducts'
import { useStockMovements } from '../hooks/useStock'
import { formatDateTime } from '../lib/formatDateTime'
import { getReasonLabel, type StockMovement } from '../lib/stock'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import notices from '../styles/notices.module.css'
import rows from '../styles/rows.module.css'
import styles from './StockMovementsPage.module.css'

/** Todo lo que cambió el stock, primero lo último. */
function StockMovementsPage() {
  const now = useNow()
  const [params] = useSearchParams()
  const productId = params.get('producto')
  const { data: products } = useAllProducts()
  const movements = useStockMovements(productId)
  const items = movements.data?.pages.flat()

  return (
    <>
      <StockHeader summary="Reservas, cargas, ventas en mostrador y correcciones" />
      {productId && (
        <div className={`${notices.notice} ${styles.product}`}>
          <p>
            Solo los de{' '}
            <strong>{products?.find(({ id }) => id === productId)?.name ?? 'un producto'}</strong>.
          </p>
          <Link to="/stock/movimientos" className={buttons.button}>
            Ver todos
          </Link>
        </div>
      )}
      {movements.isError && (
        <LoadError
          message="No se pudieron cargar los movimientos."
          onRetry={() => void movements.refetch()}
        />
      )}
      {!items ? (
        !movements.isError && (
          <p className={rows.message} role="status">
            Cargando movimientos...
          </p>
        )
      ) : items.length === 0 ? (
        <p className={rows.message}>
          Todavía no hay movimientos. Aparecen cuando un producto lleva la cuenta de cuántas hay.
        </p>
      ) : (
        <ul className={rows.list}>
          {items.map((movement) => (
            <li key={movement.id} className={`${rows.row} ${styles.columns}`}>
              <div className={rows.main}>
                <strong>{movement.products?.name}</strong>{' '}
                <span className={rows.soft}>{movement.products?.description}</span>
                <p className={rows.soft}>
                  <Reason movement={movement} />,{' '}
                  <time dateTime={movement.created_at} title={formatDateTime(movement.created_at)}>
                    {timeAgo(movement.created_at, now)}
                  </time>
                </p>
              </div>
              <div className={styles.numbers}>
                {movement.stock === null ? (
                  <span className={rows.soft}>Sin contar</span>
                ) : (
                  <>
                    <strong>
                      {movement.delta > 0 ? '+' : '−'}
                      {Math.abs(movement.delta)}
                    </strong>
                    <span className={rows.soft}>
                      {movement.stock === 1 ? 'queda 1' : `quedan ${movement.stock}`}
                    </span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {movements.hasNextPage && (
        <button
          type="button"
          className={`${buttons.button} ${styles.more}`}
          onClick={() => void movements.fetchNextPage()}
          disabled={movements.isFetchingNextPage}
        >
          {movements.isFetchingNextPage ? 'Cargando...' : 'Ver más'}
        </button>
      )}
    </>
  )
}

function Reason({ movement }: { movement: StockMovement }) {
  const label = getReasonLabel(movement)
  if (!movement.orders) return <>{label}</>
  return (
    <>
      {label}{' '}
      <Link to={`/orders/${movement.orders.id}`} className={styles.order}>
        #{String(movement.orders.order_number).padStart(4, '0')}
      </Link>
    </>
  )
}

export default StockMovementsPage
