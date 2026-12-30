import { Navigate, useSearchParams } from 'react-router-dom'
import type { OrderModalityType } from '@jaby/shared'
import LoadError from '../components/LoadError'
import OrderList from '../components/OrderList'
import OrdersView from '../components/OrdersView'
import { useNow } from '../hooks/useNow'
import { useOpenOrders } from '../hooks/useOrders'
import { byLongestWait, isAbandoned } from '../lib/orderWait'

// Las direcciones del admin de antes, que también abren los avisos. "pending" y "confirmed" son esta
const OLD_STATUS_PATHS: Record<string, string> = {
  in_progress: '/orders/listas',
  completed: '/orders/historial?estado=completadas',
  archived: '/orders/historial?estado=archivadas',
}

/** Reservas por atender. */
function OrdersPage() {
  const [params] = useSearchParams()
  const orderId = params.get('orderId')
  const oldPath = orderId
    ? `/orders/${encodeURIComponent(orderId)}`
    : OLD_STATUS_PATHS[params.get('status') ?? '']
  if (oldPath) return <Navigate to={oldPath} replace />

  return <OrdersView>{(modality) => <WaitingOrders modality={modality} />}</OrdersView>
}

function WaitingOrders({ modality }: { modality: OrderModalityType | null }) {
  const now = useNow()
  const { data, isError, refetch } = useOpenOrders()

  if (!data) {
    return isError ? (
      <LoadError message="No se pudieron cargar las reservas." onRetry={() => void refetch()} />
    ) : (
      <p role="status">Cargando reservas...</p>
    )
  }

  const shown = data.filter((order) => !modality || order.modality === modality).sort(byLongestWait)
  // Lo que quedó olvidado hace más de un mes va aparte, para que no tape lo de hoy
  const isWaiting = ({ status }: (typeof shown)[number]) =>
    status === 'pending' || status === 'confirmed'
  const current = shown.filter((order) => !isAbandoned(order, now))
  const abandoned = shown.filter((order) => isWaiting(order) && isAbandoned(order, now))

  return (
    <>
      <OrderList
        title="Nuevas"
        tone="new"
        orders={current.filter(({ status }) => status === 'pending')}
        empty="Ninguna reserva nueva."
      />
      <OrderList
        title="Para preparar"
        tone="prepare"
        orders={current.filter(({ status }) => status === 'confirmed')}
        empty="Nada para preparar."
      />
      <OrderList
        title="Esperando el pago online"
        orders={shown.filter(({ status }) => status === 'pending_payment')}
      />
      <OrderList title="De hace más de un mes" orders={abandoned} />
    </>
  )
}

export default OrdersPage
