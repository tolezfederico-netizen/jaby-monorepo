import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { formatPhone, formatPrice } from '@jaby/shared'
import ConfirmModal from '../components/ConfirmModal'
import { WhatsAppIcon } from '../components/icons'
import {
  useDeleteWithdrawal,
  useSetWithdrawalResolved,
  useWithdrawals,
  type Withdrawal,
} from '../hooks/useWithdrawals'
import { getWithdrawalMessageUrl } from '../lib/orderMessages'
import styles from './WithdrawalsPage.module.css'

const FILTERS = [
  { key: 'pending', label: 'Pendientes' },
  { key: 'resolved', label: 'Resueltas' },
  { key: 'all', label: 'Todas' },
] as const

type Filter = (typeof FILTERS)[number]['key']

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** Qué hacer con la plata, según cómo quedó el pago de la reserva vinculada. */
function paymentNote(order: NonNullable<Withdrawal['order']>): string | null {
  if (order.payment_status === 'approved') {
    return `Pagada online (${formatPrice(order.total)}): si corresponde, devolvé el dinero desde Mercado Pago.`
  }
  return order.payment_status === 'refunded' ? 'El pago ya figura devuelto.' : null
}

function WithdrawalCard({ request }: { request: Withdrawal }) {
  const setResolved = useSetWithdrawalResolved()
  const remove = useDeleteWithdrawal()
  const [confirming, setConfirming] = useState<'resolve' | 'delete' | null>(null)
  const isResolved = request.resolved_at !== null
  const busy = setResolved.isPending || remove.isPending
  const whatsappUrl = getWithdrawalMessageUrl(request)
  const note = request.order && paymentNote(request.order)

  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <span className={styles.code}>{request.code}</span>
        <span className={`${styles.badge} ${isResolved ? styles.badgeDone : ''}`}>
          {isResolved ? 'Resuelta' : 'Pendiente'}
        </span>
      </div>
      <p className={styles.name}>{request.customer_name}</p>
      <p className={styles.meta}>
        {request.customer_phone ? `${formatPhone(request.customer_phone)} · ` : ''}
        {formatDateTime(request.created_at)}
      </p>

      {request.order ? (
        <p className={styles.meta}>
          <Link to={`/orders?orderId=${request.order.id}`} className={styles.orderLink}>
            Ver la reserva #{String(request.order.order_number).padStart(4, '0')}
          </Link>
        </p>
      ) : (
        <p className={styles.meta}>
          {request.order_reference ? `Indicó la reserva "${request.order_reference}". ` : ''}
          No coincide con ninguna reserva de ese teléfono: confirmá con la persona qué compró.
        </p>
      )}
      {note && !isResolved && <p className={styles.note}>{note}</p>}

      {(setResolved.isError || remove.isError) && (
        <p className={styles.error} role="alert">
          No se pudo guardar. Revisá la conexión.
        </p>
      )}

      <div className={styles.actions}>
        {whatsappUrl && !isResolved && (
          <a
            className={styles.whatsapp}
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon size={16} />
            Responder
          </a>
        )}
        {isResolved ? (
          <>
            <button
              type="button"
              className={styles.button}
              onClick={() => setResolved.mutate({ id: request.id, resolved: false })}
              disabled={busy}
            >
              Volver a pendiente
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.danger}`}
              onClick={() => setConfirming('delete')}
              disabled={busy}
            >
              Eliminar
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.button}
            onClick={() => setConfirming('resolve')}
            disabled={busy}
          >
            Marcar como resuelta
          </button>
        )}
      </div>

      {confirming &&
        createPortal(
          <ConfirmModal
            title={confirming === 'delete' ? 'Eliminar solicitud' : 'Marcar como resuelta'}
            message={
              confirming === 'delete'
                ? `¿Eliminar la solicitud ${request.code}? No se puede recuperar. Si fue un pedido real, conviene conservarla como constancia.`
                : `¿Ya resolviste la solicitud ${request.code}? Esto no cancela la reserva ni devuelve plata.`
            }
            confirmLabel={confirming === 'delete' ? 'Eliminar' : 'Sí, está resuelta'}
            cancelLabel="Volver"
            isDanger={confirming === 'delete'}
            onConfirm={() => {
              setConfirming(null)
              if (confirming === 'delete') remove.mutate(request.id)
              else setResolved.mutate({ id: request.id, resolved: true })
            }}
            onCancel={() => setConfirming(null)}
          />,
          document.body
        )}
    </li>
  )
}

function WithdrawalsPage() {
  const { data, isLoading, isError, refetch } = useWithdrawals()
  const [filter, setFilter] = useState<Filter>('pending')
  const shown = (data ?? []).filter(
    (request) => filter === 'all' || (request.resolved_at !== null) === (filter === 'resolved')
  )

  return (
    <div>
      <div className={styles.topBar}>
        <h1 className={styles.title}>Arrepentimientos</h1>
        <div className={styles.chips}>
          {FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`${styles.chip} ${filter === key ? styles.chipActive : ''}`}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className={styles.intro}>
        Llegan desde el botón de arrepentimiento de la tienda. La persona ya recibió su código:
        respondele dentro de las 24 horas para coordinar la devolución.
      </p>

      {isLoading ? (
        <p className={styles.empty}>Cargando solicitudes...</p>
      ) : isError && !data ? (
        <div className={styles.empty} role="alert">
          <p>No se pudieron cargar las solicitudes.</p>
          <button type="button" className={styles.button} onClick={() => refetch()}>
            Reintentar
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className={styles.empty}>
          {filter === 'pending' ? 'No hay solicitudes pendientes.' : 'No hay solicitudes.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {shown.map((request) => (
            <WithdrawalCard key={request.id} request={request} />
          ))}
        </ul>
      )}
    </div>
  )
}

export default WithdrawalsPage
