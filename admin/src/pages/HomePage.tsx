import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice, isSoldOut } from '@jaby/shared'
import LoadError from '../components/LoadError'
import OrderList from '../components/OrderList'
import SectionHeader from '../components/SectionHeader'
import StoreControl from '../components/StoreControl'
import { useCategories } from '../hooks/useCategories'
import { useNotificationsBroken } from '../hooks/useNotifications'
import { useNow } from '../hooks/useNow'
import { useOpenOrders } from '../hooks/useOrders'
import { usePaymentReviews } from '../hooks/usePayments'
import { useLiveProducts } from '../hooks/useProducts'
import { useSalesReport } from '../hooks/useReports'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useWithdrawals } from '../hooks/useWithdrawals'
import { REVIEW_LABELS } from '../lib/orderPayment'
import { byLongestWait, getDelay, isAbandoned } from '../lib/orderWait'
import { needsRestock } from '../lib/productList'
import { getPeriodRange } from '../lib/reports'
import { WITHDRAWALS_PATH } from '../lib/sections'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import notices from '../styles/notices.module.css'
import list from '../components/OrderList.module.css'
import styles from './HomePage.module.css'

const WEEK = 7 * 24 * 60 * 60 * 1000

function getTodayLabel(now: number): string {
  const label = new Date(now).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Qué espera al dueño y si la tienda está tomando reservas. */
function HomePage() {
  const now = useNow()
  const { data: config, isError, refetch } = useStoreConfig()
  const { data: notificationsBroken = false } = useNotificationsBroken()

  return (
    <>
      <SectionHeader title="Inicio" summary={getTodayLabel(now)} />
      {config ? (
        <StoreControl config={config} />
      ) : (
        isError && (
          <Failure
            message="No se pudo cargar cómo está la tienda."
            onRetry={() => void refetch()}
          />
        )
      )}
      {notificationsBroken && (
        <div className={`${notices.notice} ${notices.warning} ${styles.notice}`} role="status">
          <p>Este dispositivo dejó de recibir los avisos de reservas nuevas.</p>
          <Link to="/settings/avisos" className={buttons.button}>
            Activar de nuevo
          </Link>
        </div>
      )}
      <FirstThings now={now} />
      <WaitingOrders now={now} />
      <StoreNotes now={now} threshold={config?.low_stock_threshold} />
    </>
  )
}

/** Separado de lo que tenga arriba: puede fallar una parte sola. */
function Failure(props: ComponentProps<typeof LoadError>) {
  return (
    <div className={styles.notice}>
      <LoadError {...props} />
    </div>
  )
}

/** Un renglón con qué pasa y adónde ir. */
function Item({ to, action, children }: { to: string; action: string; children: ReactNode }) {
  return (
    <li className={styles.item}>
      <span className={styles.itemText}>{children}</span>
      <Link to={to} className={buttons.button}>
        {action}
      </Link>
    </li>
  )
}

/** Lo que tiene plazo legal o plata de por medio: arriba de todo, y siempre completo. */
function FirstThings({ now }: { now: number }) {
  const withdrawals = useWithdrawals()
  const reviews = usePaymentReviews()
  const pending = (withdrawals.data ?? []).filter((request) => !request.resolved_at)
  const payments = reviews.data ?? []

  return (
    <>
      {withdrawals.isError && (
        <Failure
          message="No se pudo revisar si hay arrepentimientos."
          onRetry={() => void withdrawals.refetch()}
        />
      )}
      {reviews.isError && (
        <Failure
          message="No se pudo revisar si hay pagos para resolver."
          onRetry={() => void reviews.refetch()}
        />
      )}
      {pending.length + payments.length > 0 && (
        <section className={list.block}>
          <h2 className={list.title}>Para resolver primero</h2>
          <ul className={list.list}>
            {pending.map((request) => (
              <Item key={request.id} to={WITHDRAWALS_PATH} action="Ver">
                <strong>{request.customer_name}</strong> pidió arrepentirse{' '}
                <span className={styles.soft}>{timeAgo(request.created_at, now)}</span>
              </Item>
            ))}
            {payments.map((review) => (
              <Item key={review.payment_id} to={`/orders/${review.order.id}`} action="Ver">
                <strong>{review.order.customer_name}</strong>: {REVIEW_LABELS[review.reason]}
                {review.amount != null && `, ${formatPrice(review.amount)}`}{' '}
                <span className={styles.soft}>
                  #{String(review.order.order_number).padStart(4, '0')},{' '}
                  {timeAgo(review.created_at, now)}
                </span>
              </Item>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** Las mismas que en Reservas, y las que ya salieron pero esperan de más. */
function WaitingOrders({ now }: { now: number }) {
  const { data, isError, refetch } = useOpenOrders()

  if (!data) {
    return isError ? (
      <Failure message="No se pudieron cargar las reservas." onRetry={() => void refetch()} />
    ) : (
      <p className={styles.loading} role="status">
        Cargando reservas...
      </p>
    )
  }

  const current = data.filter((order) => !isAbandoned(order, now)).sort(byLongestWait)
  return (
    <>
      {isError && (
        <Failure message="No se pudieron actualizar las reservas." onRetry={() => void refetch()} />
      )}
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
        title="Hace rato que esperan"
        tone="ready"
        orders={current.filter((order) => order.status === 'in_progress' && getDelay(order, now))}
      />
    </>
  )
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** Lo que no corre, pero conviene saber. */
function StoreNotes({ now, threshold }: { now: number; threshold: number | undefined }) {
  const { data: orders = [] } = useOpenOrders()
  const { data: products = [], ...productsQuery } = useLiveProducts()
  const { data: categories = [], ...categoriesQuery } = useCategories()
  const today = getPeriodRange('7d', new Date(now)).to
  const { data: sales } = useSalesReport(today, today, 60_000)

  const abandoned = orders.filter(
    (order) => order.status !== 'pending_payment' && isAbandoned(order, now)
  )
  const areAllReady = abandoned.every(({ status }) => status === 'in_progress')
  const soldOut = products.filter((product) => product.is_active && isSoldOut(product))
  const longSoldOut = soldOut.filter(
    ({ out_of_stock_since: since }) => since && now - new Date(since).getTime() > WEEK
  ).length
  // Los que figuran en 0 están en los dos avisos: así cuentan lo mismo que Stock y Productos
  const low =
    threshold === undefined
      ? 0
      : products.filter((product) => needsRestock(product, threshold)).length
  const undefinedAge = categories.filter(({ age_restriction }) => !age_restriction)

  return (
    <section className={list.block}>
      <h2 className={list.title}>Tu tienda</h2>
      {(productsQuery.isError || categoriesQuery.isError) && (
        <Failure
          message="No se pudieron revisar los productos."
          onRetry={() => {
            void productsQuery.refetch()
            void categoriesQuery.refetch()
          }}
        />
      )}
      <ul className={list.list}>
        {abandoned.length > 0 && (
          <Item to={areAllReady ? '/orders/listas' : '/orders'} action="Ver">
            {plural(abandoned.length, 'reserva sigue abierta', 'reservas siguen abiertas')} desde
            hace más de un mes
          </Item>
        )}
        {soldOut.length > 0 && (
          <Item to="/stock?filter=out_of_stock" action="Ver">
            No hay de {plural(soldOut.length, 'producto', 'productos')}
            {longSoldOut > 0 && (
              <span className={styles.soft}>
                {' '}
                {longSoldOut === soldOut.length
                  ? 'desde hace más de una semana'
                  : `(${longSoldOut} desde hace más de una semana)`}
              </span>
            )}
          </Item>
        )}
        {low > 0 && (
          <Item to="/stock?filter=low_stock" action="Ver">
            Queda poco o nada de {plural(low, 'producto', 'productos')}
          </Item>
        )}
        {undefinedAge.length > 0 && (
          <Item to="/categories" action="Definir">
            Falta decir si <strong>{undefinedAge.map(({ name }) => name).join(', ')}</strong> es
            para mayores de 18. Mientras tanto, la tienda pide la edad
          </Item>
        )}
        <Item to="/reportes" action="Reportes">
          {!sales
            ? 'Cuánto vendiste y qué se vende más'
            : sales.summary.orders === 0
              ? 'Hoy todavía no se completó ninguna reserva'
              : `Hoy se ${sales.summary.orders === 1 ? 'completó' : 'completaron'} ${plural(
                  sales.summary.orders,
                  'reserva',
                  'reservas'
                )} por ${formatPrice(sales.summary.sold)}, sin contar los envíos`}
        </Item>
      </ul>
    </section>
  )
}

export default HomePage
