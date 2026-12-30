import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { formatPhone } from '@jaby/shared'
import Dialog from '../components/Dialog'
import LoadError from '../components/LoadError'
import SectionHeader from '../components/SectionHeader'
import {
  fetchAllCustomers,
  useCustomerCounts,
  useCustomers,
  type CustomerSort,
} from '../hooks/useCustomers'
import { useHistorySearch } from '../hooks/useHistorySearch'
import { useNow } from '../hooks/useNow'
import { CUSTOMERS } from '../lib/sections'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import styles from './CustomersPage.module.css'

/** `param` es lo que va en la dirección. */
const SORTS: { sort: CustomerSort; param: string | null; label: string }[] = [
  { sort: 'recent', param: null, label: 'Últimos en reservar' },
  { sort: 'orders', param: 'reservas', label: 'Más reservas' },
  { sort: 'name', param: 'nombre', label: 'Por nombre' },
]

// La base no cuenta las reservas con pago online que no se llegaron a pagar
const getOrdersText = (count: number) =>
  count === 0 ? 'No terminó de pagar' : count === 1 ? '1 reserva' : `${count} reservas`
const customersText = (count: number) => (count === 1 ? '1 cliente' : `${count} clientes`)

/** Buscar a alguien y llegar a su ficha. */
function CustomersPage() {
  const now = useNow()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const { query, text, setText } = useHistorySearch()
  const [isExporting, setIsExporting] = useState(false)
  const { data: counts } = useCustomerCounts()

  const { sort } = SORTS.find(({ param }) => param === params.get('orden')) ?? SORTS[0]
  const acceptedOnly = params.get('promo') === '1'
  const customers = useCustomers({ search: query, sort, acceptedOnly })
  const found = customers.data?.pages.flatMap((page) => page.rows)
  const count = customers.data?.pages[0]?.count ?? 0

  const change = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    // Con el state: ahí está lo que se buscó
    setParams(next, { replace: true, state })
  }

  return (
    <>
      <SectionHeader
        title={CUSTOMERS.label}
        summary={counts ? customersText(counts.total) : ' '}
        aside={
          <div className={styles.tools}>
            <input
              type="search"
              className={`${fields.input} ${rows.search}`}
              placeholder="Nombre o teléfono"
              aria-label="Buscar clientes"
              autoComplete="off"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button
              type="button"
              className={buttons.button}
              onClick={() => setIsExporting(true)}
              disabled={!counts?.total}
            >
              Bajar Excel
            </button>
          </div>
        }
      />

      <div className={rows.filters}>
        <div className={chips.chips}>
          {SORTS.map(({ sort: key, param, label }) => (
            <button
              key={key}
              type="button"
              className={chips.chip}
              aria-pressed={key === sort}
              onClick={() => change('orden', param)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={chips.chips}>
          <button
            type="button"
            className={chips.chip}
            aria-pressed={acceptedOnly}
            onClick={() => change('promo', acceptedOnly ? null : '1')}
          >
            Solo los que aceptaron promociones{counts ? ` (${counts.accepted})` : ''}
          </button>
        </div>
      </div>

      {customers.isError && (
        <LoadError
          message="No se pudieron cargar los clientes."
          onRetry={() => void customers.refetch()}
        />
      )}
      {!found ? (
        !customers.isError && (
          <p className={rows.message} role="status">
            Cargando clientes...
          </p>
        )
      ) : (
        <>
          <p className={rows.soft} role="status">
            {(query.trim() || acceptedOnly) && count > 0 && `Son ${count}.`}
          </p>
          {found.length === 0 ? (
            <p className={rows.message}>
              {query.trim()
                ? 'Nadie coincide con ese nombre o teléfono.'
                : acceptedOnly
                  ? 'Todavía nadie aceptó recibir promociones.'
                  : 'Todavía no hay clientes: aparecen con su primera reserva.'}
            </p>
          ) : (
            <ul className={rows.list}>
              {found.map((customer) => (
                <li key={customer.id} className={`${rows.row} ${styles.columns}`}>
                  <div className={rows.main}>
                    <Link to={`/customers/${customer.id}`} className={styles.name}>
                      {customer.name}
                    </Link>
                    <p className={rows.soft}>{formatPhone(customer.phone)}</p>
                  </div>
                  <span className={`${tags.tag} ${styles.promo}`}>
                    {customer.marketing_consent && 'Acepta promociones'}
                  </span>
                  <div className={styles.numbers}>
                    <span>{getOrdersText(customer.total_orders)}</span>
                    <span className={rows.soft}>
                      {customer.total_orders > 1 && 'la última '}
                      {timeAgo(customer.last_seen_at, now)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {customers.hasNextPage && (
        <button
          type="button"
          className={`${buttons.button} ${styles.more}`}
          onClick={() => void customers.fetchNextPage()}
          disabled={customers.isFetchingNextPage}
        >
          {customers.isFetchingNextPage ? 'Cargando...' : 'Ver más'}
        </button>
      )}

      {isExporting && counts && (
        <ExportDialog counts={counts} onClose={() => setIsExporting(false)} />
      )}
    </>
  )
}

interface ExportDialogProps {
  counts: { total: number; accepted: number }
  onClose: () => void
}

function ExportDialog({ counts, onClose }: ExportDialogProps) {
  const [acceptedOnly, setAcceptedOnly] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  const handleDownload = async () => {
    setIsBusy(true)
    setHasFailed(false)
    try {
      const [customers, { downloadCustomers }] = await Promise.all([
        fetchAllCustomers(acceptedOnly),
        import('../lib/customersFile'),
      ])
      downloadCustomers(
        customers,
        acceptedOnly ? 'clientes-aceptan-promociones.xlsx' : 'clientes.xlsx'
      )
    } catch {
      setHasFailed(true)
      setIsBusy(false)
      return
    }
    onClose()
  }

  return (
    <Dialog
      title="Bajar los clientes en Excel"
      onClose={() => !isBusy && onClose()}
      actions={
        <>
          <button type="button" className={buttons.button} onClick={onClose} disabled={isBusy}>
            Volver
          </button>
          <button
            type="button"
            className={`${buttons.button} ${buttons.primary}`}
            onClick={() => void handleDownload()}
            disabled={isBusy}
          >
            {isBusy ? 'Preparando...' : 'Bajar'}
          </button>
        </>
      }
    >
      <div className={chips.chips} role="group" aria-label="Qué clientes">
        <button
          type="button"
          className={chips.chip}
          aria-pressed={!acceptedOnly}
          onClick={() => setAcceptedOnly(false)}
        >
          Todos ({counts.total})
        </button>
        <button
          type="button"
          className={chips.chip}
          aria-pressed={acceptedOnly}
          onClick={() => setAcceptedOnly(true)}
          disabled={counts.accepted === 0}
        >
          Aceptaron promociones ({counts.accepted})
        </button>
      </div>
      <p>
        {acceptedOnly
          ? 'Antes del primer envío, confirmales por WhatsApp que quieren recibirlas.'
          : 'A quienes no aceptaron promociones, escribiles solo por sus reservas.'}{' '}
        El archivo tiene datos personales: cuidá con quién lo compartís.
      </p>
      {hasFailed && (
        <p className={fields.error} role="alert">
          No se pudo bajar. Revisá la conexión.
        </p>
      )}
    </Dialog>
  )
}

export default CustomersPage
