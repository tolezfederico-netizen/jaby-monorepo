import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { getDistanceSale } from '@jaby/shared'
import { useOpenOrders } from '../hooks/useOrders'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useWithdrawals } from '../hooks/useWithdrawals'
import { ORDERS, WITHDRAWALS_PATH } from '../lib/sections'
import SectionHeader from './SectionHeader'

/** Título y pestañas de Reservas, con cuántas hay en cada una. */
function OrdersHeader({ aside }: { aside?: ReactNode }) {
  const { pathname, search } = useLocation()
  const { data: config } = useStoreConfig()
  const { data: withdrawals } = useWithdrawals()
  const { data: orders } = useOpenOrders()

  // Solo para quien vende a distancia, o si ya llegó alguno
  const showWithdrawals =
    getDistanceSale(config).applies || !!withdrawals?.length || pathname === WITHDRAWALS_PATH

  // Igual que el número del menú (useWaitingOrdersCount)
  const waiting = orders?.filter(({ status }) => status === 'pending' || status === 'confirmed')
  const counts: Record<string, number | undefined> = {
    '/orders': waiting?.length,
    '/orders/listas': orders?.filter(({ status }) => status === 'in_progress').length,
    [WITHDRAWALS_PATH]: withdrawals?.filter((request) => !request.resolved_at).length,
  }

  // Retiro o delivery vale para todas las pestañas
  const modality = new URLSearchParams(search).get('mod')
  const tabs = (ORDERS.tabs ?? [])
    .filter((tab) => tab.to !== WITHDRAWALS_PATH || showWithdrawals)
    .map((tab) => ({
      ...tab,
      count: counts[tab.to],
      to: modality ? `${tab.to}?mod=${modality}` : tab.to,
    }))

  return (
    <SectionHeader
      title={ORDERS.label}
      tabs={tabs}
      summary={
        !waiting
          ? ' '
          : waiting.length === 0
            ? 'No te espera ninguna'
            : waiting.length === 1
              ? 'Te espera 1'
              : `Te esperan ${waiting.length}, primero la que más esperó`
      }
      aside={aside}
    />
  )
}

export default OrdersHeader
