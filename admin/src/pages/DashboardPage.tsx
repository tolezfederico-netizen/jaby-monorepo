import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSetStoreStatus, useStoreConfig, type StoreStatusChange } from '../hooks/useStoreConfig'
import { useNotificationsBroken } from '../hooks/useNotifications'
import { useOrders } from '../hooks/useOrders'
import { useLongOutOfStockProductCount } from '../hooks/useProducts'
import { useLowStockCount } from '../hooks/useStock'
import { formatMoment, formatPrice, getArgentinaNow, getPauseEnd } from '@jaby/shared'
import { getStatusLabel } from '../lib/orderStatus'
import { getOrderTodos, REVIEW_LABELS } from '../lib/orderTodo'
import { usePaymentReviews } from '../hooks/usePayments'
import { useWithdrawals } from '../hooks/useWithdrawals'
import ResolvePaymentButton from '../components/ResolvePaymentButton'
import { timeAgo } from '../lib/timeAgo'
import PauseStoreModal from '../components/PauseStoreModal'
import ReminderLink from '../components/ReminderLink'
import {
  BagIcon,
  CashIcon,
  CheckCircleIcon,
  ClockIcon,
  FlagIcon,
  OrdersIcon,
  ProductsIcon,
  SettingsIcon,
} from '../components/icons'
import styles from './DashboardPage.module.css'

function getTodayOrders(orders: ReturnType<typeof useOrders>['data']) {
  if (!orders) return []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return orders.filter((o) => new Date(o.created_at ?? '') >= today)
}

function getTodayLabel(): string {
  const label = new Date().toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Reservas que se muestran en "Para hacer"; el resto se cuenta al pie. */
const MAX_TODOS = 6

const TIP_STORAGE_KEY = 'admin-hide-whatsapp-tip'

function readTipHidden(): boolean {
  try {
    return localStorage.getItem(TIP_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
}

function getLastSevenDays(orders: ReturnType<typeof useOrders>['data']) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (6 - index))
    const nextDate = new Date(date)
    nextDate.setDate(date.getDate() + 1)
    return {
      key: date.toDateString(),
      label: date.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', ''),
      count: (orders ?? []).filter((order) => {
        const createdAt = new Date(order.created_at ?? '')
        return createdAt >= date && createdAt < nextDate
      }).length,
    }
  })
}

function DashboardPage() {
  const navigate = useNavigate()
  const { data: config, isLoading: configLoading } = useStoreConfig()
  const { data: orders, isLoading: ordersLoading, dataUpdatedAt } = useOrders()
  const { data: longOutOfStockCount = 0 } = useLongOutOfStockProductCount()
  const { data: lowStockCount = 0 } = useLowStockCount(config?.low_stock_threshold)
  const { data: notificationsBroken = false } = useNotificationsBroken()
  const setStoreStatus = useSetStoreStatus()

  // Las canceladas se ven en "Últimas reservas", pero no suman en los números ni en el gráfico
  const countableOrders = orders?.filter((order) => order.status !== 'cancelled')
  const todayOrders = getTodayOrders(countableOrders)
  const latestOrders = [...(orders ?? [])]
    .sort((a, b) => new Date(b.created_at ?? '').getTime() - new Date(a.created_at ?? '').getTime())
    .slice(0, 3)
  // Con la hora de la última lectura, la espera se actualiza sola cada minuto
  const todos = getOrderTodos(orders ?? [], dataUpdatedAt)
  // Los pagos para revisar van primero y se muestran todos: es plata
  const reviews = usePaymentReviews()
  const paymentReviews = reviews.data ?? []
  // Los arrepentimientos tienen plazo legal para contestar: antes que todo, y también todos
  const withdrawals = useWithdrawals()
  const pendingWithdrawals = (withdrawals.data ?? []).filter((request) => !request.resolved_at)
  const urgentCount = pendingWithdrawals.length + paymentReviews.length
  const todoCount = urgentCount + todos.length
  const shownTodos = todos.slice(0, Math.max(MAX_TODOS - urgentCount, 0))
  const weeklyOrders = getLastSevenDays(countableOrders)
  const weeklyMax = Math.max(...weeklyOrders.map((day) => day.count), 1)
  const todayRevenue = todayOrders
    .filter((order) => ['confirmed', 'in_progress', 'completed'].includes(order.status))
    .reduce((total, order) => total + order.total, 0)

  const counts = {
    pending: todayOrders.filter((o) => o.status === 'pending').length,
    confirmed: todayOrders.filter((o) => o.status === 'confirmed').length,
    in_progress: todayOrders.filter((o) => o.status === 'in_progress').length,
    completed: todayOrders.filter((o) => o.status === 'completed').length,
  }

  const [toggleError, setToggleError] = useState<string | null>(null)
  const [tipHidden, setTipHidden] = useState(readTipHidden)

  const hideTip = () => {
    setTipHidden(true)
    try {
      localStorage.setItem(TIP_STORAGE_KEY, '1')
    } catch {
      // Sin almacenamiento disponible: se oculta solo en esta sesión
    }
  }
  const [showPauseModal, setShowPauseModal] = useState(false)

  const changeStoreStatus = (change: StoreStatusChange) => {
    if (setStoreStatus.isPending) return
    setStoreStatus.mutate(change, {
      onSuccess: () => setToggleError(null),
      onError: () => {
        setToggleError('Error al cambiar el estado de la aplicación. Intentá de nuevo.')
      },
    })
  }

  const handleToggleRequest = () => {
    if (config?.is_app_active) {
      setShowPauseModal(true)
      return
    }
    changeStoreStatus({ isActive: true, reopensOn: null })
  }

  const isPaused = config?.is_app_active === false
  const now = getArgentinaNow()
  const pauseEnd = config ? getPauseEnd(config.business_schedule, config.reopens_on, now) : null

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleWrapper}>
          <h1 className={styles.title}>Hola 👋</h1>
          <span className={styles.titleSub}>
            {config?.store_name ? `${config.store_name} · ` : ''}
            {getTodayLabel()}
          </span>
        </div>
        <div className={styles.appStatusChip}>
          <div className={styles.appStatusInfo}>
            {configLoading ? (
              <span className={styles.statusLoading}>Cargando...</span>
            ) : (
              <>
                <span
                  className={`${styles.statusDot} ${
                    config?.is_app_active ? styles.statusDotActive : styles.statusDotInactive
                  }`}
                />
                <span className={styles.statusLabel}>
                  {config?.is_app_active ? 'Aplicación activa' : 'Aplicación desactivada'}
                </span>
              </>
            )}
          </div>
          <button
            className={`${styles.toggleButton} ${
              config?.is_app_active ? styles.toggleButtonDeactivate : styles.toggleButtonActivate
            }`}
            onClick={handleToggleRequest}
            disabled={configLoading || setStoreStatus.isPending}
          >
            {setStoreStatus.isPending
              ? 'Guardando...'
              : config?.is_app_active
                ? 'Desactivar'
                : 'Activar'}
          </button>
        </div>
      </div>

      {toggleError && (
        <p className={styles.toggleError} role="alert">
          {toggleError}
        </p>
      )}

      {isPaused && (
        <div className={styles.pauseNotice} role="status">
          <span>
            {pauseEnd === null
              ? 'La tienda no toma reservas hasta que la actives.'
              : `La tienda vuelve a tomar reservas ${formatMoment(pauseEnd, now)}.`}
          </span>
          <button type="button" onClick={() => setShowPauseModal(true)}>
            {config.reopens_on ? 'Cambiar la fecha' : 'Poner fecha de vuelta'}
          </button>
        </div>
      )}

      {!tipHidden && (
        <div className={styles.devTip}>
          <span>
            Para notificar clientes con más comodidad, se recomienda usar{' '}
            <strong>WhatsApp Desktop</strong>.
          </span>
          <button
            type="button"
            className={styles.devTipClose}
            onClick={hideTip}
            aria-label="Ocultar aviso"
          >
            ✕
          </button>
        </div>
      )}

      {notificationsBroken && (
        <div className={styles.stockAlert} role="status">
          <span className={styles.stockAlertIcon} aria-hidden="true">
            !
          </span>
          <span>Este dispositivo dejó de recibir los avisos de reservas nuevas.</span>
          <button onClick={() => navigate('/settings#avisos')}>Activar de nuevo</button>
        </div>
      )}

      {lowStockCount > 0 && (
        <div className={styles.stockAlert} role="status">
          <span className={styles.stockAlertIcon} aria-hidden="true">
            !
          </span>
          <span>
            {lowStockCount === 1
              ? 'Hay 1 producto con stock bajo.'
              : `Hay ${lowStockCount} productos con stock bajo.`}
          </span>
          <button onClick={() => navigate('/products?filter=low_stock')}>Ver productos</button>
        </div>
      )}

      {longOutOfStockCount > 0 && (
        <div className={styles.stockAlert} role="status">
          <span className={styles.stockAlertIcon} aria-hidden="true">
            !
          </span>
          <span>
            {longOutOfStockCount}{' '}
            {longOutOfStockCount === 1 ? 'producto lleva' : 'productos llevan'} agotado
            {longOutOfStockCount === 1 ? '' : 's'} más de una semana.
          </span>
          <button onClick={() => navigate('/products?filter=out_of_stock')}>Ver productos</button>
        </div>
      )}

      <section className={`${styles.section} ${styles.dashboardCard}`}>
        <h2 className={styles.sectionTitle}>
          Para hacer
          {todoCount > 0 && <span className={styles.sectionCount}>{todoCount}</span>}
        </h2>
        {ordersLoading || reviews.isLoading || withdrawals.isLoading ? (
          <p className={styles.loadingText}>Cargando reservas...</p>
        ) : !orders ? (
          <p className={styles.loadingText} role="alert">
            No se pudieron cargar las reservas. Revisá la conexión.
          </p>
        ) : todoCount === 0 && !reviews.isError && !withdrawals.isError ? (
          <p className={styles.loadingText}>Estás al día: ninguna reserva te está esperando.</p>
        ) : (
          <div className={styles.recentOrders}>
            {withdrawals.isError && (
              <p className={styles.loadingText} role="alert">
                No se pudieron revisar los arrepentimientos. Revisá la conexión.
              </p>
            )}
            {reviews.isError && (
              <p className={styles.loadingText} role="alert">
                No se pudieron revisar los pagos online. Revisá la conexión.
              </p>
            )}
            {pendingWithdrawals.map((request) => (
              <div key={request.id} className={styles.todoRow}>
                <button
                  type="button"
                  className={styles.todoOpen}
                  onClick={() => navigate('/arrepentimientos')}
                >
                  <span className={styles.recentOrderMain}>
                    <span className={styles.recentOrderName}>
                      {request.code} · {request.customer_name}
                    </span>
                    <span className={styles.recentOrderTime}>
                      <span className={`${styles.orderStatus} ${styles.orderStatus_cancelled}`}>
                        Arrepentimiento
                      </span>{' '}
                      {timeAgo(request.created_at, dataUpdatedAt)}
                    </span>
                  </span>
                </button>
              </div>
            ))}
            {paymentReviews.map((review) => (
              <div key={review.payment_id} className={styles.todoRow}>
                <button
                  type="button"
                  className={styles.todoOpen}
                  onClick={() => navigate(`/orders?orderId=${review.order.id}`)}
                >
                  <span className={styles.recentOrderMain}>
                    <span className={styles.recentOrderName}>
                      #{String(review.order.order_number).padStart(4, '0')} ·{' '}
                      {review.order.customer_name}
                    </span>
                    <span className={styles.recentOrderTime}>
                      <span className={`${styles.orderStatus} ${styles.orderStatus_cancelled}`}>
                        {REVIEW_LABELS[review.reason]}
                      </span>{' '}
                      {timeAgo(review.created_at, dataUpdatedAt)}
                    </span>
                  </span>
                  {review.amount != null && (
                    <span className={styles.recentOrderMeta}>{formatPrice(review.amount)}</span>
                  )}
                </button>
                <ResolvePaymentButton review={review} />
              </div>
            ))}
            {shownTodos.map(({ order, status, label, since }) => (
              <div key={order.id} className={styles.todoRow}>
                <button
                  type="button"
                  className={styles.todoOpen}
                  onClick={() => navigate(`/orders?orderId=${order.id}`)}
                >
                  <span className={styles.recentOrderMain}>
                    <span className={styles.recentOrderName}>
                      #{String(order.order_number).padStart(4, '0')} · {order.customer_name}
                    </span>
                    <span className={styles.recentOrderTime}>
                      <span className={`${styles.orderStatus} ${styles[`orderStatus_${status}`]}`}>
                        {label}
                      </span>{' '}
                      {timeAgo(since, dataUpdatedAt)}
                    </span>
                  </span>
                  <span className={styles.recentOrderMeta}>{formatPrice(order.total)}</span>
                </button>
                <ReminderLink order={order} />
              </div>
            ))}
            {todos.length > shownTodos.length && (
              <button className={styles.ordersFooterLink} onClick={() => navigate('/orders')}>
                Y {todos.length - shownTodos.length} más →
              </button>
            )}
          </div>
        )}
      </section>

      {/* Pedidos del día */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          Reservas de hoy
          <span className={styles.sectionCount}>{todayOrders.length}</span>
        </h2>

        {ordersLoading ? (
          <p className={styles.loadingText}>Cargando reservas...</p>
        ) : (
          <div className={styles.statsGrid}>
            <button
              type="button"
              className={`${styles.statCard} ${styles.statPending} ${counts.pending > 0 ? styles.statPendingAlert : ''}`}
              onClick={() => navigate('/orders?status=pending')}
            >
              <span className={styles.statIcon}>
                <ClockIcon size={20} />
              </span>
              <span className={styles.statBody}>
                <span className={styles.statNumber}>{counts.pending}</span>
                <span className={styles.statLabel}>Pendientes</span>
              </span>
            </button>
            <button
              type="button"
              className={`${styles.statCard} ${styles.statConfirmed}`}
              onClick={() => navigate('/orders?status=confirmed')}
            >
              <span className={styles.statIcon}>
                <CheckCircleIcon size={20} />
              </span>
              <span className={styles.statBody}>
                <span className={styles.statNumber}>{counts.confirmed}</span>
                <span className={styles.statLabel}>Confirmadas</span>
              </span>
            </button>
            <button
              type="button"
              className={`${styles.statCard} ${styles.statInProgress}`}
              onClick={() => navigate('/orders?status=in_progress')}
            >
              <span className={styles.statIcon}>
                <BagIcon size={20} />
              </span>
              <span className={styles.statBody}>
                <span className={styles.statNumber}>{counts.in_progress}</span>
                <span className={styles.statLabel}>En curso</span>
              </span>
            </button>
            <button
              type="button"
              className={`${styles.statCard} ${styles.statCompleted}`}
              onClick={() => navigate('/orders?status=completed')}
            >
              <span className={styles.statIcon}>
                <FlagIcon size={20} />
              </span>
              <span className={styles.statBody}>
                <span className={styles.statNumber}>{counts.completed}</span>
                <span className={styles.statLabel}>Completadas</span>
              </span>
            </button>
            <div
              className={`${styles.statCard} ${styles.statRevenue}`}
              title="Suma de reservas confirmadas, en curso y completadas"
            >
              <span className={styles.statIcon}>
                <CashIcon size={20} />
              </span>
              <span className={styles.statBody}>
                <span className={styles.statNumber}>{formatPrice(todayRevenue)}</span>
                <span className={styles.statLabel}>Reservado hoy</span>
              </span>
            </div>
          </div>
        )}
      </section>

      <div className={styles.dashboardGrid}>
        <section className={`${styles.section} ${styles.dashboardCard}`}>
          <div className={styles.cardHeading}>
            <h2 className={styles.sectionTitle}>Últimas reservas</h2>
            <button className={styles.textLink} onClick={() => navigate('/orders')}>
              Ver todas
            </button>
          </div>
          {ordersLoading ? (
            <p className={styles.loadingText}>Cargando reservas...</p>
          ) : latestOrders.length === 0 ? (
            <p className={styles.emptyText}>Todavía no hay reservas.</p>
          ) : (
            <div className={styles.recentOrders}>
              {latestOrders.map((order) => (
                <button
                  key={order.id}
                  className={styles.recentOrder}
                  onClick={() => navigate(`/orders?orderId=${order.id}`)}
                >
                  <span className={styles.recentOrderMain}>
                    <span className={styles.recentOrderName}>{order.customer_name}</span>
                    <span className={styles.recentOrderTime}>{formatTime(order.created_at)}</span>
                  </span>
                  <span className={styles.recentOrderMeta}>
                    <span>{formatPrice(order.total)}</span>
                    <span
                      className={`${styles.orderStatus} ${styles[`orderStatus_${order.status}`]}`}
                    >
                      {getStatusLabel(order.status, order.modality)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <button className={styles.ordersFooterLink} onClick={() => navigate('/orders')}>
            Ver todas las reservas →
          </button>
        </section>

        <section className={`${styles.section} ${styles.dashboardCard}`}>
          <h2 className={styles.sectionTitle}>Reservas de los últimos 7 días</h2>
          <div
            className={styles.chart}
            aria-label="Cantidad de reservas por día durante los últimos siete días"
          >
            {weeklyOrders.map((day) => (
              <div key={day.key} className={styles.chartColumn}>
                <span className={styles.chartValue}>{day.count}</span>
                <div className={styles.chartTrack}>
                  <div
                    className={styles.chartBar}
                    style={{ height: `${(day.count / weeklyMax) * 100}%` }}
                  />
                </div>
                <span className={styles.chartLabel}>{day.label}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Accesos rápidos */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Accesos rápidos</h2>
        <div className={styles.quickLinks}>
          <button className={styles.quickLink} onClick={() => navigate('/orders')}>
            <span className={styles.quickLinkIcon} aria-hidden="true">
              <OrdersIcon size={20} />
            </span>
            <span className={styles.quickLinkTitle}>Reservas</span>
            <span className={styles.quickLinkDesc}>Ver y gestionar todas las reservas</span>
          </button>
          <button className={styles.quickLink} onClick={() => navigate('/products')}>
            <span className={styles.quickLinkIcon} aria-hidden="true">
              <ProductsIcon size={20} />
            </span>
            <span className={styles.quickLinkTitle}>Productos</span>
            <span className={styles.quickLinkDesc}>Agregar, editar y pausar productos</span>
          </button>
          <button className={styles.quickLink} onClick={() => navigate('/settings')}>
            <span className={styles.quickLinkIcon} aria-hidden="true">
              <SettingsIcon size={20} />
            </span>
            <span className={styles.quickLinkTitle}>Configuración</span>
            <span className={styles.quickLinkDesc}>Horarios, delivery y banner</span>
          </button>
        </div>
      </section>

      {showPauseModal && config && (
        <PauseStoreModal
          schedule={config.business_schedule}
          isPaused={isPaused}
          reopensOn={config.reopens_on}
          onConfirm={(reopensOn) => {
            setShowPauseModal(false)
            changeStoreStatus({ isActive: false, reopensOn })
          }}
          onCancel={() => setShowPauseModal(false)}
        />
      )}
    </div>
  )
}

export default DashboardPage
