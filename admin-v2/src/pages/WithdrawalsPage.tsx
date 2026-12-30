import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { formatPhone, formatPrice } from '@jaby/shared'
import Dialog from '../components/Dialog'
import LoadError from '../components/LoadError'
import OrdersHeader from '../components/OrdersHeader'
import { useNow } from '../hooks/useNow'
import { useToast } from '../hooks/useToast'
import {
  useDeleteWithdrawal,
  useSetWithdrawalResolved,
  useWithdrawals,
  type Withdrawal,
} from '../hooks/useWithdrawals'
import { getWithdrawalMessageUrl } from '../lib/orderMessages'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import tags from '../styles/tags.module.css'
import styles from './WithdrawalsPage.module.css'

/** `param` es lo que va en la dirección. */
const FILTERS = [
  { param: null, label: 'Pendientes', empty: 'No hay solicitudes pendientes.' },
  { param: 'resueltas', label: 'Resueltas', empty: 'No hay solicitudes resueltas.' },
  { param: 'todas', label: 'Todas', empty: 'No hay solicitudes.' },
] as const

/** Qué hacer con la plata, según cómo quedó el pago de la reserva vinculada. */
function paymentNote(order: NonNullable<Withdrawal['order']>): string | null {
  if (order.payment_status === 'approved') {
    return `Pagada online (${formatPrice(order.total)}): si corresponde, devolvé el dinero desde Mercado Pago.`
  }
  return order.payment_status === 'refunded' ? 'El pago ya figura devuelto.' : null
}

function WithdrawalRow({ request, now }: { request: Withdrawal; now: number }) {
  const showToast = useToast()
  const setResolved = useSetWithdrawalResolved()
  const remove = useDeleteWithdrawal()
  const [confirming, setConfirming] = useState<'resolve' | 'delete' | null>(null)
  const isResolved = request.resolved_at !== null
  const busy = setResolved.isPending || remove.isPending
  const whatsappUrl = getWithdrawalMessageUrl(request)
  const note = request.order && paymentNote(request.order)
  const isDeleting = confirming === 'delete'

  const failure = (setResolved.isError || remove.isError) && (
    <p className={fields.error} role="alert">
      No se pudo guardar. Revisá la conexión.
    </p>
  )

  const handleConfirm = async () => {
    try {
      if (isDeleting) await remove.mutateAsync(request.id)
      else await setResolved.mutateAsync({ id: request.id, resolved: true })
    } catch {
      return
    }
    setConfirming(null)
    showToast(isDeleting ? 'Solicitud eliminada.' : 'Solicitud resuelta.')
  }

  return (
    <li className={styles.row}>
      <div className={styles.data}>
        <p>
          <strong>{request.customer_name}</strong>{' '}
          <span className={`${tags.tag} ${isResolved ? tags.ok : tags.attention}`}>
            {isResolved ? 'Resuelta' : 'Pendiente'}
          </span>
        </p>
        <p className={styles.soft}>
          {request.code}, {timeAgo(request.created_at, now)}
          {request.customer_phone && `, ${formatPhone(request.customer_phone)}`}
        </p>
        <p className={styles.soft}>
          {request.order ? (
            <Link to={`/orders/${request.order.id}`}>
              Reserva #{String(request.order.order_number).padStart(4, '0')}
            </Link>
          ) : (
            <>
              {request.order_reference && `Indicó la reserva "${request.order_reference}". `}
              No coincide con ninguna reserva de ese teléfono: confirmá con la persona cuál es.
            </>
          )}
        </p>
        {note && !isResolved && <p>{note}</p>}
        {!confirming && failure}
      </div>

      <div className={styles.actions}>
        {isResolved ? (
          <>
            <button
              type="button"
              className={buttons.button}
              onClick={() => setResolved.mutate({ id: request.id, resolved: false })}
              disabled={busy}
            >
              Volver a pendiente
            </button>
            <button
              type="button"
              className={`${buttons.button} ${buttons.danger}`}
              onClick={() => setConfirming('delete')}
              disabled={busy}
            >
              Eliminar
            </button>
          </>
        ) : (
          <>
            {whatsappUrl && (
              <a
                className={buttons.button}
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Responder
              </a>
            )}
            <button
              type="button"
              className={buttons.button}
              onClick={() => setConfirming('resolve')}
              disabled={busy}
            >
              Marcar como resuelta
            </button>
          </>
        )}
      </div>

      {confirming && (
        <Dialog
          title={
            isDeleting
              ? `Eliminar la solicitud ${request.code}`
              : `¿Ya resolviste la solicitud ${request.code}?`
          }
          onClose={() => !busy && setConfirming(null)}
          actions={
            <>
              <button
                type="button"
                className={buttons.button}
                onClick={() => setConfirming(null)}
                disabled={busy}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${isDeleting ? buttons.danger : buttons.primary}`}
                onClick={() => void handleConfirm()}
                disabled={busy}
              >
                {busy ? 'Guardando...' : isDeleting ? 'Eliminar' : 'Sí, está resuelta'}
              </button>
            </>
          }
        >
          <p>
            {isDeleting
              ? 'No se puede recuperar. Si fue un pedido real, conviene conservarla como constancia.'
              : 'Esto no cancela la reserva ni devuelve plata.'}
          </p>
          {failure}
        </Dialog>
      )}
    </li>
  )
}

/** Solicitudes de arrepentimiento. */
function WithdrawalsPage() {
  const now = useNow()
  const { data, isError, refetch } = useWithdrawals()
  const [params, setParams] = useSearchParams()
  const current = FILTERS.find(({ param }) => param === params.get('estado')) ?? FILTERS[0]
  const shown = (data ?? []).filter(
    (request) =>
      current.param === 'todas' ||
      (request.resolved_at !== null) === (current.param === 'resueltas')
  )

  const handleFilter = (param: string | null) => {
    const next = new URLSearchParams(params)
    if (param) next.set('estado', param)
    else next.delete('estado')
    setParams(next, { replace: true })
  }

  return (
    <>
      <OrdersHeader />
      <p className={styles.intro}>
        Llegan desde el botón de arrepentimiento de la tienda. La persona ya recibió su código:
        respondele dentro de las 24 horas para coordinar la devolución.
      </p>
      <div className={chips.chips}>
        {FILTERS.map(({ param, label }) => (
          <button
            key={label}
            type="button"
            className={chips.chip}
            onClick={() => handleFilter(param)}
            aria-pressed={param === current.param}
          >
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        isError ? (
          <LoadError
            message="No se pudieron cargar las solicitudes."
            onRetry={() => void refetch()}
          />
        ) : (
          <p role="status">Cargando solicitudes...</p>
        )
      ) : shown.length === 0 ? (
        <p className={styles.empty}>{current.empty}</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((request) => (
            <WithdrawalRow key={request.id} request={request} now={now} />
          ))}
        </ul>
      )}
    </>
  )
}

export default WithdrawalsPage
