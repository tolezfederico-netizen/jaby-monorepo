import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { formatPrice } from '@jaby/shared'
import LoadError from '../components/LoadError'
import SectionHeader from '../components/SectionHeader'
import { useNow } from '../hooks/useNow'
import { useSalesReport, useUnsoldProducts, type SalesReport } from '../hooks/useReports'
import { getBucketLabel, getPeriod, getPeriodRange, PERIODS } from '../lib/reports'
import { REPORTS } from '../lib/sections'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import rows from '../styles/rows.module.css'
import styles from './ReportsPage.module.css'

const UNSOLD_DAYS = [30, 60, 90] as const

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** Cuánto se vendió, qué sale más y qué no sale. */
function ReportsPage() {
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const period = getPeriod(params.get('periodo'))
  const { from, to } = getPeriodRange(period, new Date(now))
  const { data, isError, isPlaceholderData, refetch } = useSalesReport(from, to)

  return (
    <>
      <SectionHeader
        title={REPORTS.label}
        summary="Reservas entregadas o retiradas. El envío va aparte y el mostrador no suma plata."
      />
      <div className={rows.filters}>
        <div className={chips.chips}>
          {PERIODS.map(({ key, slug, label }) => (
            <button
              key={key}
              type="button"
              className={chips.chip}
              aria-pressed={period === key}
              onClick={() => setParams({ periodo: slug }, { replace: true })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <LoadError
          message={
            data ? 'No se pudieron actualizar los números.' : 'No se pudieron cargar los reportes.'
          }
          onRetry={() => void refetch()}
        />
      )}
      {data ? (
        <div className={isPlaceholderData ? styles.stale : undefined} aria-busy={isPlaceholderData}>
          <Summary report={data} />
          {data.summary.orders === 0 ? (
            <p className={rows.message}>No hay reservas completadas en este período.</p>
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
      ) : (
        !isError && (
          <p className={rows.message} role="status">
            Cargando reportes...
          </p>
        )
      )}
      <UnsoldProducts />
    </>
  )
}

function Summary({ report: { summary } }: { report: SalesReport }) {
  const stats = [
    { label: 'Vendido', value: formatPrice(summary.sold) },
    { label: 'Reservas', value: String(summary.orders) },
    { label: 'Promedio por reserva', value: formatPrice(summary.average) },
    { label: 'Unidades', value: String(summary.units) },
    { label: 'Envíos cobrados', value: formatPrice(summary.delivery_fees) },
  ]
  return (
    <dl className={styles.stats}>
      {stats.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function SalesChart({ report }: { report: SalesReport }) {
  const [selected, setSelected] = useState<string | null>(null)
  const { series, grouping } = report
  const best = Math.max(...series.map((bucket) => bucket.sold), 0)
  // En el celular no entran todas las etiquetas: se muestran como mucho 6
  const labelEvery = Math.ceil(series.length / 6)
  const active = series.find((bucket) => bucket.period === selected)

  return (
    <section className={styles.section}>
      <h2 className={styles.title}>Vendido por {grouping === 'day' ? 'día' : 'mes'}</h2>
      <p className={rows.soft} aria-live="polite">
        {active
          ? `${getBucketLabel(active.period, grouping).long}: ${formatPrice(active.sold)} en ${plural(active.orders, 'reserva', 'reservas')}`
          : `El mayor: ${formatPrice(best)}. Tocá una barra para ver el detalle.`}
      </p>
      <div className={styles.chart} onMouseLeave={() => setSelected(null)}>
        {series.map((bucket, index) => {
          const label = getBucketLabel(bucket.period, grouping)
          return (
            <button
              key={bucket.period}
              type="button"
              className={styles.column}
              aria-pressed={bucket.period === selected}
              onMouseEnter={() => setSelected(bucket.period)}
              onFocus={() => setSelected(bucket.period)}
              onClick={() => setSelected(bucket.period)}
              aria-label={`${label.long}: ${formatPrice(bucket.sold)}`}
            >
              <span className={styles.track}>
                <span
                  className={styles.bar}
                  style={{ height: `${(bucket.sold / (best || 1)) * 100}%` }}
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

interface RankedRowProps {
  name: ReactNode
  value: string
  /** De 0 a 100. */
  share: number
}

/** Nombre, número y una barra para comparar con los demás. */
function RankedRow({ name, value, share }: RankedRowProps) {
  return (
    <li className={styles.ranked}>
      <span className={styles.rankedName}>{name}</span>
      <span className={rows.soft}>{value}</span>
      <span className={styles.meter} aria-hidden="true">
        <span style={{ width: `${share}%` }} />
      </span>
    </li>
  )
}

function TopProducts({ report }: { report: SalesReport }) {
  const [by, setBy] = useState<'units' | 'amount'>('units')
  const products = by === 'units' ? report.top_units : report.top_amount
  const max = Math.max(...products.map((product) => product[by]), 1)

  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2 className={styles.title}>Más vendidos</h2>
        <div className={chips.chips}>
          {(['units', 'amount'] as const).map((key) => (
            <button
              key={key}
              type="button"
              className={chips.chip}
              onClick={() => setBy(key)}
              aria-pressed={by === key}
            >
              {key === 'units' ? 'Por unidades' : 'Por monto'}
            </button>
          ))}
        </div>
      </div>
      <ol className={rows.list}>
        {products.map((product) => (
          <RankedRow
            key={product.product_id ?? product.name}
            name={
              product.product_id ? (
                <Link to={`/products/${product.product_id}`} className={styles.link}>
                  {product.name}
                </Link>
              ) : (
                product.name
              )
            }
            value={`${plural(product.units, 'unidad', 'unidades')}, ${formatPrice(product.amount)}`}
            share={(product[by] / max) * 100}
          />
        ))}
      </ol>
    </section>
  )
}

function ModalitySplit({ report }: { report: SalesReport }) {
  const { pickup, delivery } = report.modality
  const total = pickup.sold + delivery.sold

  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2 className={styles.title}>Retiro y delivery</h2>
      </div>
      <ul className={rows.list}>
        {[
          { name: 'Retiro', ...pickup },
          { name: 'Delivery', ...delivery },
        ].map(({ name, sold, orders }) => {
          const share = total > 0 ? Math.round((sold / total) * 100) : 0
          return (
            <RankedRow
              key={name}
              name={`${name}, ${share}%`}
              value={`${plural(orders, 'reserva', 'reservas')}, ${formatPrice(sold)}`}
              share={share}
            />
          )
        })}
      </ul>
    </section>
  )
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

function UnsoldProducts() {
  const [days, setDays] = useState<(typeof UNSOLD_DAYS)[number]>(30)
  const { data, isError, isPlaceholderData, refetch } = useUnsoldProducts(days)

  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2 className={styles.title}>Sin ventas</h2>
        <div className={chips.chips}>
          {UNSOLD_DAYS.map((option) => (
            <button
              key={option}
              type="button"
              className={chips.chip}
              onClick={() => setDays(option)}
              aria-pressed={days === option}
            >
              {option} días
            </button>
          ))}
        </div>
      </div>
      <p className={rows.soft}>
        Productos publicados que en {days} días no salieron en ninguna reserva ni en el mostrador.
      </p>
      {isError && (
        <LoadError
          message="No se pudieron cargar los productos sin ventas."
          onRetry={() => void refetch()}
        />
      )}
      {!data ? (
        !isError && (
          <p className={rows.message} role="status">
            Cargando...
          </p>
        )
      ) : data.total === 0 ? (
        <p className={rows.message}>Ninguno: todos salieron, o son nuevos.</p>
      ) : (
        <div className={isPlaceholderData ? styles.stale : undefined} aria-busy={isPlaceholderData}>
          <ul className={rows.list}>
            {data.products.map((product) => (
              <li key={product.id} className={styles.unsold}>
                <span className={styles.rankedName}>
                  <Link to={`/products/${product.id}`} className={styles.link}>
                    {product.name}
                  </Link>{' '}
                  {product.brand && <span className={rows.soft}>{product.brand}</span>}
                </span>
                <span className={rows.soft}>
                  {product.last_sale
                    ? `Última venta: ${formatDate(product.last_sale)}`
                    : 'Sin ventas registradas'}
                  {product.stock !== null && `. Hay ${product.stock}`}
                </span>
              </li>
            ))}
          </ul>
          {data.total > data.products.length && (
            <div className={styles.rest}>
              <p className={rows.soft}>
                Se muestran {data.products.length} de {data.total}.
              </p>
              <Link to="/products" className={buttons.button}>
                Ir a Productos
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default ReportsPage
