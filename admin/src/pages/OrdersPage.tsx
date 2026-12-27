import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  RECENT_ORDERS_DAYS,
  useArchivedOrders,
  useOrder,
  useOlderOrders,
  useOrderCounts,
  useOrders,
  useUpdateOrderStatus,
  useDeleteOrder,
  useArchiveOrder,
} from '../hooks/useOrders'
import type { OrderWithItemsType } from '../hooks/useOrders'
import type { OrderStatusType } from '@jaby/shared'
import { canCancel, canDelete, getNextStep, getStatusLabel, TAB_STATUSES } from '../lib/orderStatus'
import type { TabStatus } from '../lib/orderStatus'
import { getOrderMessageUrl } from '../lib/orderMessages'
import { getCancelPaymentWarning, getPaymentBadge } from '../lib/orderPayment'
import { REVIEW_LABELS } from '../lib/orderTodo'
import { useHasPayment, usePaymentReviews } from '../hooks/usePayments'
import type { PaymentReview } from '../hooks/usePayments'
import ResolvePaymentButton from '../components/ResolvePaymentButton'
import { timeAgo } from '../lib/timeAgo'
import ConfirmModal from '../components/ConfirmModal'
import ReminderLink from '../components/ReminderLink'
import { useAllProducts } from '../hooks/useProducts'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PhoneIcon,
  PinIcon,
  ProductsIcon,
  ScooterIcon,
  StoreIcon,
  TrashIcon,
  WhatsAppIcon,
} from '../components/icons'
import { formatPhone, formatPrice, getOrderAmounts, toWhatsAppNumber } from '@jaby/shared'
import styles from './OrdersPage.module.css'

type FilterStatus = TabStatus | 'all' | 'archived'
type FilterModality = 'all' | 'pickup' | 'delivery'

function getFilterStatus(status: string | null): FilterStatus {
  if (status === 'archived') return 'archived'
  return TAB_STATUSES.includes(status as TabStatus) ? (status as TabStatus) : 'all'
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function countUnits(order: OrderWithItemsType): number {
  return (order.order_items ?? []).reduce((sum, item) => sum + item.quantity, 0)
}

function isToday(iso: string | null | undefined): boolean {
  if (!iso) return false
  const date = new Date(iso)
  return date.toDateString() === new Date().toDateString()
}

type UnattendedUrgency = 'none' | 'warning' | 'critical' | 'abandoned'

function getUnattendedUrgency(order: OrderWithItemsType): UnattendedUrgency {
  if (order.status !== 'pending' || !order.created_at || order.is_archived) return 'none'
  const ageMs = Date.now() - new Date(order.created_at).getTime()
  const ONE_DAY_MS = 24 * 60 * 60 * 1000
  const THREE_DAYS_MS = 3 * ONE_DAY_MS
  const THIRTY_DAYS_MS = 30 * ONE_DAY_MS

  if (ageMs <= ONE_DAY_MS) return 'none'
  if (ageMs <= THREE_DAYS_MS) return 'warning'
  if (ageMs <= THIRTY_DAYS_MS) return 'critical'
  return 'abandoned'
}

function getDateGroup(order: OrderWithItemsType): 'Hoy' | 'Ayer' | 'Esta semana' | 'Más antiguas' {
  if (!order.created_at) return 'Más antiguas'
  const date = new Date(order.created_at)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date >= today) return 'Hoy'
  if (date >= yesterday) return 'Ayer'
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  return date >= weekStart ? 'Esta semana' : 'Más antiguas'
}

interface OrderCardProps {
  order: OrderWithItemsType
  isSelected: boolean
  onClick: () => void
  onQuickConfirm: (order: OrderWithItemsType) => void
  isConfirming: boolean
  onArchive: (order: OrderWithItemsType) => void
  isArchiving: boolean
}

function OrderCard({
  order,
  isSelected,
  onClick,
  onQuickConfirm,
  isConfirming,
  onArchive,
  isArchiving,
}: OrderCardProps) {
  const urgency = getUnattendedUrgency(order)
  const paymentBadge = getPaymentBadge(order)

  const urgencyCardClass =
    urgency === 'warning'
      ? styles.cardUnattended_warning
      : urgency === 'critical'
        ? styles.cardUnattended_critical
        : urgency === 'abandoned'
          ? styles.cardUnattended_abandoned
          : ''

  return (
    <div
      className={`${styles.card} ${styles[`card_${order.status}`]} ${isSelected ? styles.cardSelected : ''} ${urgencyCardClass} ${order.is_archived ? styles.card_archived : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      <div className={styles.cardHeader}>
        <span className={styles.orderNumber}>#{String(order.order_number).padStart(4, '0')}</span>
        <span className={`${styles.statusBadge} ${styles[`badge_${order.status}`]}`}>
          {getStatusLabel(order.status, order.modality)}
        </span>
        {paymentBadge && (
          <span className={`${styles.statusBadge} ${styles[`payment_${paymentBadge.tone}`]}`}>
            {paymentBadge.label}
          </span>
        )}
        {order.is_archived && (
          <span className={`${styles.statusBadge} ${styles.badge_archived}`}>Archivado</span>
        )}
        {urgency === 'warning' && (
          <span className={`${styles.unattendedBadge} ${styles.unattendedBadge_warning}`}>
            ! Sin atender
          </span>
        )}
        {urgency === 'critical' && (
          <span className={`${styles.unattendedBadge} ${styles.unattendedBadge_critical}`}>
            ! Sin atender
          </span>
        )}
        {urgency === 'abandoned' && (
          <span className={`${styles.unattendedBadge} ${styles.unattendedBadge_abandoned}`}>
            Abandonado
          </span>
        )}
        <span className={styles.timeAgo}>{timeAgo(order.created_at)}</span>
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardBodyMain}>
          <span className={styles.customerName}>{order.customer_name}</span>
          {order.customer_address && (
            <span className={styles.address}>{order.customer_address}</span>
          )}
        </div>
        <div className={styles.cardTotalBox}>
          <span className={styles.cardTotal}>{formatPrice(order.total)}</span>
          <span className={styles.cardItems}>
            {countUnits(order)} {countUnits(order) === 1 ? 'producto' : 'productos'}
          </span>
        </div>
      </div>
      <div className={styles.cardFooter}>
        <span className={styles.cardMeta}>
          <span className={styles.modality}>
            {order.modality === 'delivery' ? (
              <>
                <ScooterIcon size={15} /> Delivery
              </>
            ) : (
              <>
                <StoreIcon size={15} /> Retiro
              </>
            )}
          </span>
          <span className={styles.metaDot} aria-hidden="true">
            ·
          </span>
          <span className={styles.createdAt}>{formatDate(order.created_at)}</span>
        </span>
        <div className={styles.cardActions}>
          {order.status === 'pending' && !order.is_archived && urgency === 'abandoned' && (
            <button
              type="button"
              className={styles.archiveButton}
              onClick={(event) => {
                event.stopPropagation()
                onArchive(order)
              }}
              disabled={isArchiving}
            >
              {isArchiving ? 'Archivando...' : 'Archivar'}
            </button>
          )}
          {order.status === 'pending' && !order.is_archived && urgency !== 'abandoned' && (
            <button
              type="button"
              className={styles.quickConfirmButton}
              onClick={(event) => {
                event.stopPropagation()
                onQuickConfirm(order)
              }}
              disabled={isConfirming}
            >
              {isConfirming ? 'Confirmando...' : 'Confirmar'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

interface OrderDetailPanelProps {
  order: OrderWithItemsType | null
  reviews: PaymentReview[]
  onStatusChange: (id: string, status: OrderStatusType, order: OrderWithItemsType) => void
  onCancelOrder: (order: OrderWithItemsType) => void
  onDelete: (order: OrderWithItemsType) => void
  onClose: () => void
  isPending: boolean
  statusError: string | null
  isPanelOpen: boolean
  onArchiveToggle: (order: OrderWithItemsType, is_archived: boolean) => void
  isArchiving: boolean
  productImages: Map<string, string | null | undefined>
  position: { index: number; total: number } | null
  onPrev: () => void
  onNext: () => void
}

function OrderDetailPanel({
  order,
  reviews,
  onStatusChange,
  onCancelOrder,
  onDelete,
  onClose,
  isPending,
  statusError,
  isPanelOpen,
  onArchiveToggle,
  isArchiving,
  productImages,
  position,
  onPrev,
  onNext,
}: OrderDetailPanelProps) {
  const isOnline = order?.payment_method === 'mercadopago'
  const hasPayment = useHasPayment(order?.id ?? '', isOnline)

  if (!order) {
    return null
  }

  const nextStep = getNextStep(order.status, order.modality)
  const paymentBadge = getPaymentBadge(order)
  // Mientras no se sabe si entró plata, no se ofrece eliminar
  const showDelete = canDelete(order.status) && (!isOnline || hasPayment.data === false)

  return (
    <div className={`${styles.panel} ${isPanelOpen ? styles.panelVisible : ''}`}>
      <div className={styles.panelHeader}>
        <span className={styles.panelOrderNumber}>
          #{String(order.order_number).padStart(4, '0')}
        </span>
        <div className={styles.panelHeaderRight}>
          {position && (
            <div className={styles.panelNav} aria-label="Navegar entre reservas">
              <button
                type="button"
                className={styles.panelNavBtn}
                onClick={onPrev}
                disabled={position.index <= 0}
                aria-label="Reserva anterior"
              >
                <ChevronLeftIcon size={16} />
              </button>
              <span className={styles.panelNavCount}>
                {position.index + 1} / {position.total}
              </span>
              <button
                type="button"
                className={styles.panelNavBtn}
                onClick={onNext}
                disabled={position.index >= position.total - 1}
                aria-label="Reserva siguiente"
              >
                <ChevronRightIcon size={16} />
              </button>
            </div>
          )}
          <button
            type="button"
            className={styles.archivePanelButton}
            onClick={() => onArchiveToggle(order, !order.is_archived)}
            disabled={isArchiving}
          >
            {order.is_archived ? 'Desarchivar' : 'Archivar'}
          </button>
          <button className={styles.panelCloseBtn} onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className={styles.panelBadges}>
          <span className={`${styles.statusBadge} ${styles[`badge_${order.status}`]}`}>
            {getStatusLabel(order.status, order.modality)}
          </span>
          {paymentBadge && (
            <span className={`${styles.statusBadge} ${styles[`payment_${paymentBadge.tone}`]}`}>
              {paymentBadge.label}
            </span>
          )}
          {order.is_archived && (
            <span className={`${styles.statusBadge} ${styles.badge_archived}`}>Archivado</span>
          )}
        </div>
      </div>

      <div className={styles.panelBody}>
        <div className={styles.panelCol}>
          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>Cliente</span>
            <span className={styles.panelValue}>{order.customer_name}</span>
            {order.anonymized_at && (
              <span className={styles.panelSubValue}>
                Datos personales borrados el {formatDate(order.anonymized_at)}
              </span>
            )}
            {order.customer_address && (
              <div className={styles.contactRow}>
                <span className={styles.panelSubValue}>{order.customer_address}</span>
                <a
                  className={styles.mapsLink}
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customer_address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <PinIcon size={15} /> Ver en Maps
                </a>
              </div>
            )}
            {order.customer_phone && (
              <div className={styles.contactRow}>
                <span className={`${styles.panelSubValue} ${styles.iconLine}`}>
                  <PhoneIcon size={15} /> {formatPhone(order.customer_phone)}
                </span>
                <a
                  className={styles.waLink}
                  href={`https://wa.me/${toWhatsAppNumber(order.customer_phone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppIcon size={15} /> WhatsApp
                </a>
              </div>
            )}
            <ReminderLink key={order.id} order={order} />
          </div>

          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>Modalidad</span>
            <span className={`${styles.panelValue} ${styles.iconLine}`}>
              {order.modality === 'delivery' ? (
                <>
                  <ScooterIcon size={18} /> Delivery
                </>
              ) : (
                <>
                  <StoreIcon size={18} /> Retiro en local
                </>
              )}
            </span>
          </div>

          {isOnline && (
            <div className={styles.panelSection}>
              <span className={styles.panelLabel}>Pago online</span>
              <span className={styles.panelValue}>
                {order.paid_amount != null
                  ? `${formatPrice(order.paid_amount)} por Mercado Pago`
                  : 'Mercado Pago'}
              </span>
              {order.paid_at && (
                <span className={styles.panelSubValue}>
                  Acreditado el {formatDate(order.paid_at)}
                </span>
              )}
              {order.status === 'pending_payment' && order.payment_expires_at && (
                <span className={styles.panelSubValue}>
                  Tiene hasta el {formatDate(order.payment_expires_at)} para pagar
                </span>
              )}
              {reviews.map((review) => (
                <div key={review.payment_id} className={styles.paymentReview}>
                  <span>
                    <strong>{REVIEW_LABELS[review.reason]}</strong>
                    {review.amount != null && ` · ${formatPrice(review.amount)}`} · Operación{' '}
                    {review.payment_id}
                  </span>
                  <ResolvePaymentButton review={review} />
                </div>
              ))}
            </div>
          )}

          {order.notes && (
            <div className={styles.panelSection}>
              <span className={styles.panelLabel}>Notas del cliente</span>
              <p className={styles.noteCallout}>{order.notes}</p>
            </div>
          )}
        </div>

        <div className={`${styles.panelCol} ${styles.panelColRight}`}>
          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>
              Productos
              <span className={styles.unitsChip}>
                {countUnits(order)} {countUnits(order) === 1 ? 'unidad' : 'unidades'}
              </span>
            </span>
            <ul className={styles.itemsList}>
              {(order.order_items ?? []).map((item) => {
                const imageUrl = item.product_id ? productImages.get(item.product_id) : null
                return (
                  <li key={item.id} className={styles.item}>
                    {imageUrl ? (
                      <img src={imageUrl} alt="" className={styles.itemThumb} loading="lazy" />
                    ) : (
                      <span className={`${styles.itemThumb} ${styles.itemThumbEmpty}`}>
                        <ProductsIcon size={18} />
                      </span>
                    )}
                    <span className={styles.itemName}>
                      <strong className={styles.itemQty}>{item.quantity}x</strong>{' '}
                      {item.product_name}
                    </span>
                    <span className={styles.itemSubtotal}>{formatPrice(item.subtotal)}</span>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className={styles.totals}>
            <div className={styles.totalRow}>
              <span>Subtotal</span>
              <span>{formatPrice(getOrderAmounts(order).subtotal)}</span>
            </div>
            {order.modality === 'delivery' && (
              <div className={styles.totalRow}>
                <span>Envío</span>
                <span>
                  {order.delivery_cost != null && order.delivery_cost > 0
                    ? formatPrice(order.delivery_cost)
                    : 'A confirmar'}
                </span>
              </div>
            )}
            <div className={`${styles.totalRow} ${styles.totalRowFinal}`}>
              <span>Total</span>
              <span>{formatPrice(order.total)}</span>
            </div>
          </div>

          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>Historial</span>
            <div className={styles.timestamps}>
              <div className={styles.timestampRow}>
                <span className={styles.timestampDot} />
                <span>Creado: {formatDate(order.created_at)}</span>
              </div>
              {order.confirmed_at && (
                <div className={styles.timestampRow}>
                  <span className={`${styles.timestampDot} ${styles.timestampDotConfirmed}`} />
                  <span>Confirmada: {formatDate(order.confirmed_at)}</span>
                </div>
              )}
              {order.in_progress_at && (
                <div className={styles.timestampRow}>
                  <span className={`${styles.timestampDot} ${styles.timestampDotInProgress}`} />
                  <span>
                    {getStatusLabel('in_progress', order.modality)}:{' '}
                    {formatDate(order.in_progress_at)}
                  </span>
                </div>
              )}
              {order.completed_at && (
                <div className={styles.timestampRow}>
                  <span className={`${styles.timestampDot} ${styles.timestampDotCompleted}`} />
                  <span>
                    {getStatusLabel('completed', order.modality)}: {formatDate(order.completed_at)}
                  </span>
                </div>
              )}
              {order.cancelled_at && (
                <div className={styles.timestampRow}>
                  <span className={`${styles.timestampDot} ${styles.timestampDotCancelled}`} />
                  <span>Cancelada: {formatDate(order.cancelled_at)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {statusError && (
        <p className={`${styles.errorToast} ${styles.panelError}`} role="alert">
          {statusError}
        </p>
      )}

      <div className={styles.panelFooter}>
        {canCancel(order.status) && (
          <button
            type="button"
            className={styles.deleteButton}
            onClick={() => onCancelOrder(order)}
            disabled={isPending}
          >
            Cancelar reserva
          </button>
        )}
        {showDelete && (
          <button type="button" className={styles.deleteButton} onClick={() => onDelete(order)}>
            <TrashIcon size={16} />
            Eliminar
          </button>
        )}
        {nextStep && (
          <button
            className={styles.actionButton}
            onClick={() => onStatusChange(order.id, nextStep.status, order)}
            disabled={isPending}
          >
            {isPending ? 'Guardando...' : nextStep.label}
          </button>
        )}
      </div>
    </div>
  )
}

function OrdersPage() {
  const { data: orders, isLoading } = useOrders()
  const updateStatus = useUpdateOrderStatus()
  const deleteOrder = useDeleteOrder()
  const archiveOrder = useArchiveOrder()
  const { data: products } = useAllProducts()
  const [searchParams, setSearchParams] = useSearchParams()

  const filterStatus = getFilterStatus(searchParams.get('status'))
  const [filterModality, setFilterModality] = useState<FilterModality>('all')
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [orderToDelete, setOrderToDelete] = useState<OrderWithItemsType | null>(null)
  const [orderToCancel, setOrderToCancel] = useState<OrderWithItemsType | null>(null)
  const [pendingWaUrl, setPendingWaUrl] = useState<string | null>(null)
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [searchCustomer, setSearchCustomer] = useState('')
  const [showTodayOnly, setShowTodayOnly] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [showOlder, setShowOlder] = useState(false)
  const { data: counts } = useOrderCounts()
  const olderOrders = useOlderOrders(showOlder)
  const archivedQuery = useArchivedOrders(filterStatus === 'archived')

  useEffect(() => {
    const orderId = searchParams.get('orderId')
    if (orderId) {
      setSelectedOrderId(orderId)
      setIsPanelOpen(true)
    }
  }, [searchParams])

  // Recientes + abiertos, más los completados antiguos si se pidieron; los archivados van aparte
  const activeOrders = [...(orders ?? []), ...(olderOrders.data?.pages.flat() ?? [])]
  const archivedOrders = archivedQuery.data?.pages.flat() ?? []
  const pagedQuery = filterStatus === 'archived' ? archivedQuery : olderOrders
  const isListLoading = filterStatus === 'archived' ? archivedQuery.isLoading : isLoading

  const countByStatus = (status: TabStatus) =>
    counts?.[status] ?? activeOrders.filter((o) => o.status === status).length

  const ordersToFilter = filterStatus === 'archived' ? archivedOrders : activeOrders

  const filtered = ordersToFilter
    .filter((o) => {
      if (filterStatus !== 'all' && filterStatus !== 'archived' && o.status !== filterStatus)
        return false
      if (filterModality !== 'all' && o.modality !== filterModality) return false
      if (showTodayOnly && !isToday(o.created_at)) return false
      if (!o.customer_name.toLocaleLowerCase().includes(searchCustomer.trim().toLocaleLowerCase()))
        return false
      return true
    })
    .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())

  const dateGroups = ['Hoy', 'Ayer', 'Esta semana', 'Más antiguas'] as const

  const productImages = new Map<string, string | null | undefined>(
    (products ?? []).map((product) => [product.id, product.image_url] as const)
  )

  const selectedIndex = selectedOrderId ? filtered.findIndex((o) => o.id === selectedOrderId) : -1
  const panelPosition = selectedIndex >= 0 ? { index: selectedIndex, total: filtered.length } : null

  const goToOrder = (offset: number) => {
    if (selectedIndex < 0) return
    const target = filtered[selectedIndex + offset]
    if (target) setSelectedOrderId(target.id)
  }

  useEffect(() => {
    if (!isPanelOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsPanelOpen(false)
        setSelectedOrderId(null)
      } else if (event.key === 'ArrowLeft') {
        goToOrder(-1)
      } else if (event.key === 'ArrowRight') {
        goToOrder(1)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })

  const listedOrder = selectedOrderId
    ? ([...activeOrders, ...archivedOrders].find((o) => o.id === selectedOrderId) ?? null)
    : null
  // Desde el inicio se puede abrir una reserva vieja o archivada, que la lista no tiene cargada
  const unlisted = useOrder(selectedOrderId, !isLoading && !listedOrder)
  const selectedOrder = listedOrder ?? (selectedOrderId ? (unlisted.data ?? null) : null)
  const { data: paymentReviews = [] } = usePaymentReviews()
  const reviewsOf = (orderId: string | undefined) =>
    paymentReviews.filter((review) => review.order_id === orderId)

  const showStatusError = (order: OrderWithItemsType) => {
    setStatusError(
      `No se pudo cambiar el estado de la reserva #${String(order.order_number).padStart(4, '0')}. Fijate cómo figura ahora y, si hace falta, probá de nuevo.`
    )
    window.setTimeout(() => setStatusError(null), 6000)
  }

  const handleStatusChange = (id: string, status: OrderStatusType, order: OrderWithItemsType) => {
    if (updateStatus.isPending) return
    updateStatus.mutate(
      { id, status },
      {
        onSuccess: () => {
          const url = getOrderMessageUrl(status, order)
          if (url) setPendingWaUrl(url)
        },
        onError: () => showStatusError(order),
      }
    )
  }

  const handleArchive = (order: OrderWithItemsType, is_archived: boolean = true) => {
    if (archiveOrder.isPending) return
    archiveOrder.mutate(
      { id: order.id, is_archived },
      {
        onSuccess: () => {
          setSuccessMessage(
            is_archived
              ? `Reserva #${String(order.order_number).padStart(4, '0')} archivada.`
              : `Reserva #${String(order.order_number).padStart(4, '0')} desarchivada.`
          )
          window.setTimeout(() => setSuccessMessage(null), 3000)
        },
        onError: () => console.error('Error al archivar el pedido', order.id),
      }
    )
  }

  const handleCancelConfirm = () => {
    if (!orderToCancel) return
    handleStatusChange(orderToCancel.id, 'cancelled', orderToCancel)
    setOrderToCancel(null)
  }

  const handleDeleteRequest = (order: OrderWithItemsType) => setOrderToDelete(order)
  const handleDeleteConfirm = async () => {
    if (!orderToDelete) return
    try {
      await deleteOrder.mutateAsync(orderToDelete.id)
      if (selectedOrderId === orderToDelete.id) {
        setSelectedOrderId(null)
        setIsPanelOpen(false)
      }
      setOrderToDelete(null)
    } catch {
      console.error('Error al eliminar el pedido', orderToDelete.id)
      setOrderToDelete(null)
    }
  }
  const handleDeleteCancel = () => setOrderToDelete(null)

  const handleWaConfirm = () => {
    if (pendingWaUrl) window.open(pendingWaUrl, '_blank')
    setPendingWaUrl(null)
  }

  const handleWaCancel = () => setPendingWaUrl(null)

  const handleQuickConfirm = (order: OrderWithItemsType) => {
    if (updateStatus.isPending) return
    updateStatus.mutate(
      { id: order.id, status: 'confirmed' },
      {
        onSuccess: () => {
          setSuccessMessage(`Reserva #${String(order.order_number).padStart(4, '0')} confirmada.`)
          window.setTimeout(() => setSuccessMessage(null), 3000)
        },
        onError: () => showStatusError(order),
      }
    )
  }

  const handleStatusFilterChange = (status: FilterStatus) => {
    const nextSearchParams = new URLSearchParams(searchParams)
    if (status === 'all') {
      nextSearchParams.delete('status')
    } else {
      nextSearchParams.set('status', status)
    }
    setSearchParams(nextSearchParams)
  }

  return (
    <div className={`${styles.page} ${selectedOrder ? styles.pageHasSelection : ''}`}>
      <div className={styles.listColumn}>
        <div className={styles.filtersWrapper}>
          <div className={styles.filtersTop}>
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Buscar por nombre de cliente..."
              value={searchCustomer}
              onChange={(event) => setSearchCustomer(event.target.value)}
            />
            <div className={styles.filterChips}>
              <div className={styles.filterInline}>
                <span className={styles.filterLabel}>Modalidad</span>
                <div className={styles.filterGroup}>
                  {(['all', 'pickup', 'delivery'] as const).map((m) => (
                    <button
                      key={m}
                      className={`${styles.filterBtn} ${filterModality === m ? styles.filterBtnActive : ''}`}
                      onClick={() => setFilterModality(m)}
                    >
                      {m === 'all' ? 'Todas' : m === 'pickup' ? 'Retiro' : 'Delivery'}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className={`${styles.filterBtn} ${showTodayOnly ? styles.filterBtnActive : ''}`}
                onClick={() => setShowTodayOnly((current) => !current)}
              >
                Solo hoy
              </button>
            </div>
          </div>

          <div className={`${styles.filterGroup} ${styles.statusGroup}`}>
            <button
              className={`${styles.filterBtn} ${filterStatus === 'all' ? styles.filterBtnActive : ''}`}
              onClick={() => handleStatusFilterChange('all')}
            >
              Todas
              <span className={`${styles.filterCount} ${styles.filterCount_all}`}>
                {counts?.active ?? activeOrders.length}
              </span>
            </button>
            {TAB_STATUSES.map((s) => (
              <button
                key={s}
                className={`${styles.filterBtn} ${filterStatus === s ? styles.filterBtnActive : ''}`}
                onClick={() => handleStatusFilterChange(s)}
              >
                {getStatusLabel(s, filterModality === 'all' ? undefined : filterModality)}
                <span className={`${styles.filterCount} ${styles[`filterCount_${s}`]}`}>
                  {countByStatus(s)}
                </span>
              </button>
            ))}
            <button
              className={`${styles.filterBtn} ${filterStatus === 'archived' ? styles.filterBtnActive : ''}`}
              onClick={() => handleStatusFilterChange('archived')}
            >
              Archivadas
              <span className={`${styles.filterCount} ${styles.filterCount_archived}`}>
                {counts?.archived ?? archivedOrders.length}
              </span>
            </button>
          </div>
        </div>

        {successMessage && (
          <p className={styles.successToast} role="status">
            {successMessage}
          </p>
        )}

        {statusError && !selectedOrder && (
          <p className={styles.errorToast} role="alert">
            {statusError}
          </p>
        )}

        {isListLoading ? (
          <p className={styles.loadingText}>Cargando reservas...</p>
        ) : filtered.length === 0 ? (
          <p className={styles.emptyText}>No hay reservas con estos filtros.</p>
        ) : (
          <div className={styles.groupedList}>
            {dateGroups.map((group) => {
              const ordersInGroup = filtered.filter((order) => getDateGroup(order) === group)
              if (ordersInGroup.length === 0) return null
              return (
                <section key={group} className={styles.orderGroup}>
                  <h2 className={styles.groupTitle}>{group}</h2>
                  <div
                    className={`${styles.list} ${selectedOrder ? styles.listWithSelection : ''}`}
                  >
                    {ordersInGroup.map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        isSelected={selectedOrder?.id === order.id}
                        isConfirming={updateStatus.isPending}
                        onQuickConfirm={handleQuickConfirm}
                        isArchiving={archiveOrder.isPending}
                        onArchive={(o) => handleArchive(o, true)}
                        onClick={() => {
                          setSelectedOrderId(order.id)
                          setIsPanelOpen(true)
                        }}
                      />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}

        {!isListLoading && (
          <div className={styles.loadMoreRow}>
            {filterStatus !== 'archived' && !showOlder && (
              <>
                <p className={styles.loadMoreHint}>
                  Se muestran las reservas de los últimos {RECENT_ORDERS_DAYS} días y las que siguen
                  abiertas.
                </p>
                <button
                  type="button"
                  className={styles.filterBtn}
                  onClick={() => setShowOlder(true)}
                >
                  Ver más antiguas
                </button>
              </>
            )}
            {(filterStatus === 'archived' || showOlder) && pagedQuery.hasNextPage && (
              <button
                type="button"
                className={styles.filterBtn}
                onClick={() => pagedQuery.fetchNextPage()}
                disabled={pagedQuery.isFetchingNextPage}
              >
                {pagedQuery.isFetchingNextPage ? 'Cargando...' : 'Cargar más'}
              </button>
            )}
            {showOlder &&
              filterStatus !== 'archived' &&
              olderOrders.isFetching &&
              !olderOrders.isFetchingNextPage && (
                <p className={styles.loadMoreHint}>Cargando reservas antiguas...</p>
              )}
          </div>
        )}
      </div>

      {isPanelOpen && selectedOrder && (
        <div
          className={styles.panelOverlay}
          onClick={() => {
            setIsPanelOpen(false)
            setSelectedOrderId(null)
          }}
        />
      )}
      <OrderDetailPanel
        order={selectedOrder}
        reviews={reviewsOf(selectedOrder?.id)}
        onStatusChange={handleStatusChange}
        onCancelOrder={setOrderToCancel}
        onDelete={handleDeleteRequest}
        isPending={updateStatus.isPending}
        statusError={statusError}
        onClose={() => {
          setIsPanelOpen(false)
          setSelectedOrderId(null)
        }}
        isPanelOpen={isPanelOpen}
        onArchiveToggle={handleArchive}
        isArchiving={archiveOrder.isPending}
        productImages={productImages}
        position={panelPosition}
        onPrev={() => goToOrder(-1)}
        onNext={() => goToOrder(1)}
      />

      {orderToDelete && (
        <ConfirmModal
          title="Eliminar reserva"
          message={`¿Eliminar la reserva #${String(orderToDelete.order_number).padStart(4, '0')} de ${orderToDelete.customer_name}? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          isDanger={true}
          onConfirm={handleDeleteConfirm}
          onCancel={handleDeleteCancel}
        />
      )}

      {orderToCancel && (
        <ConfirmModal
          title="Cancelar reserva"
          message={`¿Cancelar la reserva #${String(orderToCancel.order_number).padStart(4, '0')} de ${orderToCancel.customer_name}? No se puede volver atrás.${getCancelPaymentWarning(orderToCancel, reviewsOf(orderToCancel.id).length > 0)}`}
          confirmLabel="Cancelar reserva"
          cancelLabel="Volver"
          isDanger={true}
          onConfirm={handleCancelConfirm}
          onCancel={() => setOrderToCancel(null)}
        />
      )}

      {pendingWaUrl && (
        <ConfirmModal
          title="Notificar al cliente"
          message="¿Querés enviarle un mensaje de WhatsApp al cliente avisándole del cambio?"
          confirmLabel="Sí, notificar"
          cancelLabel="No"
          isDanger={false}
          onConfirm={handleWaConfirm}
          onCancel={handleWaCancel}
        />
      )}
    </div>
  )
}

export default OrdersPage
