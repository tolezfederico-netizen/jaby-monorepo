import LoadError from '../components/LoadError'
import OrderList from '../components/OrderList'
import OrdersView from '../components/OrdersView'
import { useOpenOrders } from '../hooks/useOrders'
import { byLongestWait } from '../lib/orderWait'

/** Las que ya salieron del mostrador y falta cerrar. */
function ReadyOrdersPage() {
  const { data, isError, refetch } = useOpenOrders()
  const ready = data?.filter(({ status }) => status === 'in_progress').sort(byLongestWait)

  return (
    <OrdersView>
      {(modality) =>
        ready ? (
          <>
            {modality !== 'delivery' && (
              <OrderList
                title="Listas para retirar"
                tone="ready"
                orders={ready.filter((order) => order.modality === 'pickup')}
                empty="Ninguna lista para retirar."
              />
            )}
            {modality !== 'pickup' && (
              <OrderList
                title="En camino"
                tone="ready"
                orders={ready.filter((order) => order.modality === 'delivery')}
                empty="Ninguna en camino."
              />
            )}
          </>
        ) : isError ? (
          <LoadError message="No se pudieron cargar las reservas." onRetry={() => void refetch()} />
        ) : (
          <p role="status">Cargando reservas...</p>
        )
      }
    </OrdersView>
  )
}

export default ReadyOrdersPage
