import { useState } from 'react'
import type { MouseEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { formatPhone, formatPrice, toWhatsAppNumber } from '@jaby/shared'
import Dialog from '../components/Dialog'
import LoadError from '../components/LoadError'
import OrderList from '../components/OrderList'
import { useCustomer, useDeleteCustomer, type CustomerType } from '../hooks/useCustomers'
import { useCustomerOrders } from '../hooks/useOrders'
import { useToast } from '../hooks/useToast'
import { getCustomerSummary } from '../lib/customers'
import { formatFullDate } from '../lib/formatDateTime'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import page from './OrderPage.module.css'

/** Un cliente, con sus reservas. */
function CustomerPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data: customer, isError, refetch } = useCustomer(id)

  const handleBack = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    // Hacia atrás vuelve también lo buscado. Con la dirección abierta directo no hay adónde volver
    if (!(window.history.state as { idx?: number } | null)?.idx) return
    event.preventDefault()
    navigate(-1)
  }

  return (
    <>
      <nav className={page.nav}>
        <Link to="/customers" className={page.navLink} onClick={handleBack}>
          ← Volver
        </Link>
      </nav>
      {customer ? (
        <CustomerDetail key={customer.id} customer={customer} />
      ) : isError ? (
        <LoadError message="No se pudo cargar el cliente." onRetry={() => void refetch()} />
      ) : customer === null ? (
        <h1 className={page.name}>No encontramos ese cliente</h1>
      ) : (
        <p role="status">Cargando cliente...</p>
      )}
    </>
  )
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

function CustomerDetail({ customer }: { customer: CustomerType }) {
  const { data: orders, isError, refetch } = useCustomerOrders(customer.phone)
  const summary = orders && getCustomerSummary(orders)
  // La última va primero
  const addresses = [customer.last_address, ...customer.address_history].filter(
    (address, i, all): address is string => !!address && all.indexOf(address) === i
  )

  return (
    <>
      <header className={page.header}>
        <div>
          <h1 className={page.name}>{customer.name}</h1>
          <p className={page.soft}>
            {!summary
              ? ' '
              : [
                  summary.completed === 0
                    ? 'Ninguna reserva completada'
                    : `${plural(summary.completed, 'reserva completada', 'reservas completadas')} por ${formatPrice(summary.sold)}, sin contar los envíos`,
                  summary.cancelled > 0 && plural(summary.cancelled, 'cancelada', 'canceladas'),
                ]
                  .filter(Boolean)
                  .join('. ') + '.'}
          </p>
        </div>
        <a
          className={buttons.button}
          href={`https://wa.me/${toWhatsAppNumber(customer.phone)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp
        </a>
      </header>

      <div className={page.columns}>
        <div className={page.column}>
          {isError && (
            <LoadError
              message="No se pudieron cargar sus reservas."
              onRetry={() => void refetch()}
            />
          )}
          {orders ? (
            <OrderList
              title="Sus reservas"
              orders={orders}
              empty="No quedó ninguna reserva suya."
              hideCustomer
            />
          ) : (
            !isError && <p role="status">Cargando reservas...</p>
          )}
        </div>

        <aside className={page.column}>
          <section className={page.box}>
            <h2>Datos</h2>
            <p>{formatPhone(customer.phone)}</p>
            {addresses.map((address) => (
              <p key={address}>
                {address}{' '}
                <a
                  className={page.mapLink}
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Ver ${address} en Maps`}
                >
                  Ver en Maps
                </a>
              </p>
            ))}
            <p className={page.soft}>
              {customer.marketing_consent
                ? 'Aceptó recibir promociones. Confirmalo por WhatsApp antes del primer envío.'
                : 'No aceptó promociones: escribile solo por sus reservas.'}
            </p>
            <dl className={page.dates}>
              <div>
                <dt>Primera reserva</dt>
                <dd>{formatFullDate(customer.first_seen_at)}</dd>
              </div>
              <div>
                <dt>Última reserva</dt>
                <dd>{formatFullDate(customer.last_seen_at)}</dd>
              </div>
            </dl>
          </section>
          <DeleteCustomer
            customer={customer}
            openNumbers={summary?.open.map(({ order_number }) => order_number)}
          />
        </aside>
      </div>
    </>
  )
}

interface DeleteCustomerProps {
  customer: CustomerType
  /** Las que hay que cerrar antes. Sin cargar, lo controla igual la base. */
  openNumbers?: number[]
}

function DeleteCustomer({ customer, openNumbers = [] }: DeleteCustomerProps) {
  const navigate = useNavigate()
  const showToast = useToast()
  const remove = useDeleteCustomer()
  const [isConfirming, setIsConfirming] = useState(false)

  const handleDelete = async () => {
    let orders: number
    try {
      orders = await remove.mutateAsync(customer.id)
    } catch {
      return
    }
    navigate('/customers', { replace: true })
    showToast(
      orders === 0
        ? 'Se borraron sus datos.'
        : `Se borraron sus datos, también de ${plural(orders, 'reserva', 'reservas')}.`
    )
  }

  return (
    <div className={page.actions}>
      <button
        type="button"
        className={`${buttons.button} ${buttons.danger}`}
        onClick={() => {
          remove.reset()
          setIsConfirming(true)
        }}
        disabled={openNumbers.length > 0}
      >
        Borrar sus datos
      </button>
      {openNumbers.length > 0 && (
        <p className={fields.help}>
          Para borrarlos, primero cerrá{' '}
          {openNumbers.map((number) => `#${String(number).padStart(4, '0')}`).join(', ')}.
        </p>
      )}
      {isConfirming && (
        <Dialog
          title={`Borrar los datos de ${customer.name}`}
          onClose={() => !remove.isPending && setIsConfirming(false)}
          actions={
            <>
              <button
                type="button"
                className={buttons.button}
                onClick={() => setIsConfirming(false)}
                disabled={remove.isPending}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.danger}`}
                onClick={() => void handleDelete()}
                disabled={remove.isPending}
              >
                {remove.isPending ? 'Borrando...' : 'Borrar sus datos'}
              </button>
            </>
          }
        >
          <p>
            Se borran su ficha y, en sus reservas, el nombre, el teléfono, la dirección y las notas.
            Las reservas y sus montos quedan. No se puede deshacer.
          </p>
          {remove.isError && (
            <p className={fields.error} role="alert">
              {remove.error.message}
            </p>
          )}
        </Dialog>
      )}
    </div>
  )
}

export default CustomerPage
