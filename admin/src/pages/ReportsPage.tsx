import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatPrice } from '@jaby/shared'
import { useSalesReport, useUnsoldProducts, type SalesReport } from '../hooks/useReports'
import { getBucketLabel, getPeriodRange, PERIODS, type PeriodKey } from '../lib/reports'
import styles from './ReportsPage.module.css'

const UNSOLD_DAYS = [30, 60, 90] as const

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

function SalesChart({ report }: { report: SalesReport }) {
  const [selected, setSelected] = useState<string | null>(null)
  const { series, grouping } = report
  const max = Math.max(...series.map((bucket) => bucket.sold), 1)
  // En el celular no entran todas las etiquetas: se muestran como mucho 6
  const labelEvery = Math.ceil(series.length / 6)
  const active = series.find((bucket) => bucket.period === selected)

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>Vendido por {grouping === 'day' ? 'día' : 'mes'}</h2>
      <p className={styles.readout} aria-live="polite">
        {active
          ? `${getBucketLabel(active.period, grouping).long}: ${formatPrice(active.sold)} en ${plural(active.orders, 'reserva', 'reservas')}`
          : `El mayor: ${formatPrice(Math.max(...series.map((bucket) => bucket.sold), 0))}. Tocá una barra para ver el detalle.`}
      </p>
      <div className={styles.chart} onMouseLeave={() => setSelected(null)}>
        {series.map((bucket, index) => {
          const label = getBucketLabel(bucket.period, grouping)
          return (
            <button
              key={bucket.period}
              type="button"
              className={`${styles.column} ${bucket.period === selected ? styles.columnActive : ''}`}
              onMouseEnter={() => setSelected(bucket.period)}
              onFocus={() => setSelected(bucket.period)}
              onClick={() => setSelected(bucket.period)}
              aria-label={`${label.long}: ${formatPrice(bucket.sold)}`}
            >
              <span className={styles.track}>
                <span
                  className={styles.bar}
                  style={{ height: `${(bucket.sold / max) * 100}%` }}
                  data-empty={bucket.sold === 0}
                />
              </span>
              <span className={styles.axisLabel}>
                {(series.length - 1 - index) % labelEvery === 0 ? label.short : ''}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function ModalitySplit({ report }: { report: SalesReport }) {
  const { pickup, delivery } = report.modality
  const total = pickup.sold + delivery.sold
  const rows = [
    { label: 'Retiro', ...pickup },
    { label: 'Delivery', ...delivery },
  ]

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>Retiro y delivery</h2>
      <ul className={styles.rows}>
        {rows.map((row) => {
          const share = total > 0 ? Math.round((row.sold / total) * 100) : 0
          return (
            <li key={row.label}>
              <div className={styles.rowLine}>
                <span className={styles.rowName}>{row.label}</span>
                <span className={styles.rowValue}>
                  {formatPrice(row.sold)} · {share}%
                </span>
              </div>
              <div className={styles.meter}>
                <span style={{ width: `${share}%` }} />
              </div>
              <span className={styles.meta}>{plural(row.orders, 'reserva', 'reservas')}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function TopProducts({ report }: { report: SalesReport }) {
  const [by, setBy] = useState<'units' | 'amount'>('units')
  const products = by === 'units' ? report.top_units : report.top_amount
  const max = Math.max(...products.map((product) => product[by]), 1)

  return (
    <section className={styles.card}>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Más vendidos</h2>
        <div className={styles.chips}>
          {(['units', 'amount'] as const).map((key) => (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${by === key ? styles.chipActive : ''}`}
              onClick={() => setBy(key)}
              aria-pressed={by === key}
            >
              {key === 'units' ? 'Por unidades' : 'Por monto'}
            </button>
          ))}
        </div>
      </div>
      {products.length === 0 ? (
        <p className={styles.meta}>No hay ventas en este período.</p>
      ) : (
        <ol className={styles.rows}>
          {products.map((product) => (
            <li key={product.product_id ?? product.name}>
              <div className={styles.rowLine}>
                <span className={styles.rowName}>{product.name}</span>
                <span className={styles.rowValue}>
                  {plural(product.units, 'unidad', 'unidades')} · {formatPrice(product.amount)}
                </span>
              </div>
              <div className={styles.meter}>
                <span style={{ width: `${(product[by] / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function UnsoldProducts() {
  const [days, setDays] = useState<(typeof UNSOLD_DAYS)[number]>(30)
  const { data, isLoading, isError } = useUnsoldProducts(days)

  return (
    <section className={styles.card}>
      <div className={styles.cardHeading}>
        <h2 className={styles.cardTitle}>Sin ventas</h2>
        <div className={styles.chips}>
          {UNSOLD_DAYS.map((option) => (
            <button
              key={option}
              type="button"
              className={`${styles.chip} ${days === option ? styles.chipActive : ''}`}
              onClick={() => setDays(option)}
              aria-pressed={days === option}
            >
              {option} días
            </button>
          ))}
        </div>
      </div>
      <p className={styles.meta}>
        Productos a la venta que no se reservaron ni se vendieron en mostrador en {days} días.
      </p>
      {isLoading ? (
        <p className={styles.meta}>Cargando...</p>
      ) : isError || !data ? (
        <p className={styles.error} role="alert">
          No se pudieron cargar. Revisá la conexión.
        </p>
      ) : data.total === 0 ? (
        <p className={styles.meta}>Todos los productos tuvieron ventas.</p>
      ) : (
        <>
          <ul className={styles.unsold}>
            {data.products.map((product) => (
              <li key={product.id}>
                <span className={styles.rowName}>
                  {product.name}
                  {product.brand ? ` · ${product.brand}` : ''}
                </span>
                <span className={styles.meta}>
                  {product.last_sale
                    ? `Última venta: ${formatDate(product.last_sale)}`
                    : 'Sin ventas registradas'}
                  {product.stock != null ? ` · stock ${product.stock}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.meta}>
            {data.total > data.products.length
              ? `Se muestran ${data.products.length} de ${data.total}. `
              : `${plural(data.total, 'producto', 'productos')}. `}
            <Link to="/products" className={styles.link}>
              Ir a Productos
            </Link>
          </p>
        </>
      )}
    </section>
  )
}

function ReportsPage() {
  const [period, setPeriod] = useState<PeriodKey>('30d')
  const { from, to } = getPeriodRange(period)
  const { data, isLoading, isError, isPlaceholderData, refetch } = useSalesReport(from, to)

  return (
    <div>
      <div className={styles.topBar}>
        <h1 className={styles.title}>Reportes</h1>
        <div className={styles.chips}>
          {PERIODS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${period === key ? styles.chipActive : ''}`}
              onClick={() => setPeriod(key)}
              aria-pressed={period === key}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className={styles.intro}>
        Cuenta las reservas entregadas o retiradas, por el día en que se completaron. El envío va
        aparte y las ventas de mostrador no suman plata, porque no tienen precio cargado.
      </p>

      <div className={styles.content}>
        {isLoading ? (
          <p className={styles.empty}>Cargando reportes...</p>
        ) : !data ? (
          <div className={styles.empty} role="alert">
            <p>No se pudieron cargar los reportes.</p>
            <button type="button" className={styles.chip} onClick={() => refetch()}>
              Reintentar
            </button>
          </div>
        ) : (
          <div className={`${styles.content} ${isPlaceholderData ? styles.stale : ''}`}>
            {isError && (
              <p className={styles.error} role="alert">
                No se pudieron actualizar los números. Revisá la conexión.
              </p>
            )}
            <dl className={styles.stats}>
              {[
                { label: 'Vendido', value: formatPrice(data.summary.sold) },
                {
                  label: 'Ticket promedio',
                  value: formatPrice(data.summary.average),
                  note: plural(data.summary.orders, 'reserva', 'reservas'),
                },
                { label: 'Unidades', value: String(data.summary.units) },
                { label: 'Envíos cobrados', value: formatPrice(data.summary.delivery_fees) },
              ].map((stat) => (
                <div key={stat.label} className={styles.stat}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                  {stat.note && <dd className={styles.meta}>{stat.note}</dd>}
                </div>
              ))}
            </dl>
            {data.summary.orders === 0 ? (
              <p className={styles.empty}>No hay reservas completadas en este período.</p>
            ) : (
              <>
                <SalesChart key={`${from}-${to}`} report={data} />
                <div className={styles.grid}>
                  <TopProducts report={data} />
                  <ModalitySplit report={data} />
                </div>
              </>
            )}
          </div>
        )}
        <UnsoldProducts />
      </div>
    </div>
  )
}

export default ReportsPage
