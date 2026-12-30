import { useSearchParams } from 'react-router-dom'
import type { OrderModalityType } from '@jaby/shared'
import LoadError from '../components/LoadError'
import OrderList from '../components/OrderList'
import OrdersView from '../components/OrdersView'
import { useArchivedOpenOrders, useOrderHistory, type HistoryFilter } from '../hooks/useOrders'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import notices from '../styles/notices.module.css'
import styles from './OrderHistoryPage.module.css'

/** `param` es lo que va en la dirección. */
const FILTERS: { filter: HistoryFilter; param: string | null; label: string }[] = [
  { filter: 'all', param: null, label: 'Todas' },
  { filter: 'completed', param: 'completadas', label: 'Completadas' },
  { filter: 'cancelled', param: 'canceladas', label: 'Canceladas' },
  { filter: 'archived', param: 'archivadas', label: 'Archivadas' },
]

/** Lo cerrado y lo archivado. */
function OrderHistoryPage() {
  return <OrdersView>{(modality) => <History modality={modality} />}</OrdersView>
}

function History({ modality }: { modality: OrderModalityType | null }) {
  const [params, setParams] = useSearchParams()
  const current = FILTERS.find(({ param }) => param === params.get('estado')) ?? FILTERS[0]
  const history = useOrderHistory(current.filter, modality)
  const archivedOpen = useArchivedOpenOrders()
  const showsArchived = current.filter === 'all' || current.filter === 'archived'
  const unclosed = showsArchived
    ? (archivedOpen.data ?? []).filter((order) => !modality || order.modality === modality)
    : []

  const handleFilter = (param: string | null) => {
    const next = new URLSearchParams(params)
    if (param) next.set('estado', param)
    else next.delete('estado')
    setParams(next, { replace: true })
  }

  return (
    <>
      <div className={`${chips.chips} ${styles.filters}`}>
        {FILTERS.map(({ filter, param, label }) => (
          <button
            key={filter}
            type="button"
            className={chips.chip}
            aria-pressed={filter === current.filter}
            onClick={() => handleFilter(param)}
          >
            {label}
          </button>
        ))}
      </div>

      {showsArchived && archivedOpen.isError && (
        <LoadError
          message="No se pudo revisar si quedó alguna archivada sin cerrar."
          onRetry={() => void archivedOpen.refetch()}
        />
      )}
      {unclosed.length > 0 && (
        <>
          <p className={`${notices.notice} ${notices.warning} ${styles.notice}`}>
            Se archivaron sin cerrar: el cliente todavía las ve pendientes y retienen el stock.
          </p>
          <OrderList title="Sin cerrar" orders={unclosed} />
        </>
      )}

      {history.data ? (
        <OrderList
          title={current.filter === 'all' ? 'Cerradas' : current.label}
          orders={history.data.pages.flat()}
          empty="No hay reservas acá."
          hideCount={history.hasNextPage}
        />
      ) : history.isError ? (
        <LoadError
          message="No se pudo cargar el historial."
          onRetry={() => void history.refetch()}
        />
      ) : (
        <p role="status">Cargando historial...</p>
      )}

      {history.hasNextPage && (
        <button
          type="button"
          className={`${buttons.button} ${styles.more}`}
          onClick={() => void history.fetchNextPage()}
          disabled={history.isFetchingNextPage}
        >
          {history.isFetchingNextPage ? 'Cargando...' : 'Ver más antiguas'}
        </button>
      )}
    </>
  )
}

export default OrderHistoryPage
