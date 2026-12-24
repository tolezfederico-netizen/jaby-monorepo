import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as XLSX from 'xlsx-js-style'
import {
  fetchAllCustomers,
  useCustomerCounts,
  useCustomers,
  useDeleteCustomer,
} from '../hooks/useCustomers'
import type { CustomerSort, CustomerType } from '../hooks/useCustomers'
import ConfirmModal from '../components/ConfirmModal'
import {
  AlertIcon,
  CheckCircleIcon,
  CloseIcon,
  PinIcon,
  ScooterIcon,
  StoreIcon,
  TrashIcon,
  WhatsAppIcon,
} from '../components/icons'
import { formatPhone, toWhatsAppNumber } from '@jaby/shared'
import styles from './CustomersPage.module.css'

type SortKey = CustomerSort
type PromoFilter = 'all' | 'accepted'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

function modalityLabel(modality: string | null): string | null {
  if (modality === 'delivery') return 'Delivery'
  if (modality === 'pickup') return 'Retiro'
  return null
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return ''
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (diff < 60) return 'hace un momento'
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`
  return `hace ${Math.floor(diff / 86400)} d`
}

function exportToExcel(customers: CustomerType[], fileName: string) {
  const headers = [
    'Nombre',
    'Teléfono',
    'Reservas realizadas',
    'Última modalidad',
    'Última dirección',
    'Historial de direcciones',
    'Primera reserva',
    'Última reserva',
    'Acepta promociones',
  ]

  const colWidths = [25, 18, 22, 20, 30, 45, 25, 25, 20]

  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.total_orders,
    c.last_modality === 'delivery'
      ? 'Delivery'
      : c.last_modality === 'pickup'
        ? 'Retiro en local'
        : '',
    c.last_address ?? '',
    c.address_history.join(' / '),
    c.first_seen_at
      ? new Date(c.first_seen_at).toLocaleString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
    c.last_seen_at
      ? new Date(c.last_seen_at).toLocaleString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
    c.marketing_consent ? 'Sí' : 'No',
  ])

  const wsData = [headers, ...rows]
  const ws = XLSX.utils.aoa_to_sheet(wsData)

  // Anchos de columna
  ws['!cols'] = colWidths.map((w) => ({ wch: w }))

  // Estilos del header
  const headerStyle = {
    font: { bold: true, color: { rgb: 'FFFFFF' }, name: 'Calibri', sz: 11 },
    fill: { fgColor: { rgb: '1E3A5F' }, patternType: 'solid' },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: {
      top: { style: 'thin', color: { rgb: 'C0C8D0' } },
      bottom: { style: 'thin', color: { rgb: 'C0C8D0' } },
      left: { style: 'thin', color: { rgb: 'C0C8D0' } },
      right: { style: 'thin', color: { rgb: 'C0C8D0' } },
    },
  }

  // Estilos de filas de datos
  const rowStyleEven = {
    font: { name: 'Calibri', sz: 11 },
    fill: { fgColor: { rgb: 'F0F4F8' }, patternType: 'solid' },
    alignment: { vertical: 'center' },
    border: {
      top: { style: 'thin', color: { rgb: 'C0C8D0' } },
      bottom: { style: 'thin', color: { rgb: 'C0C8D0' } },
      left: { style: 'thin', color: { rgb: 'C0C8D0' } },
      right: { style: 'thin', color: { rgb: 'C0C8D0' } },
    },
  }

  const rowStyleOdd = {
    font: { name: 'Calibri', sz: 11 },
    fill: { fgColor: { rgb: 'FFFFFF' }, patternType: 'solid' },
    alignment: { vertical: 'center' },
    border: {
      top: { style: 'thin', color: { rgb: 'C0C8D0' } },
      bottom: { style: 'thin', color: { rgb: 'C0C8D0' } },
      left: { style: 'thin', color: { rgb: 'C0C8D0' } },
      right: { style: 'thin', color: { rgb: 'C0C8D0' } },
    },
  }

  const totalRows = wsData.length
  const totalCols = headers.length

  for (let R = 0; R < totalRows; R++) {
    for (let C = 0; C < totalCols; C++) {
      const cellRef = XLSX.utils.encode_cell({ r: R, c: C })
      if (!ws[cellRef]) ws[cellRef] = { v: '', t: 's' }
      ws[cellRef].s = R === 0 ? headerStyle : R % 2 === 0 ? rowStyleEven : rowStyleOdd
    }
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Clientes')

  XLSX.writeFile(wb, fileName, { cellStyles: true })
}

function ModalityIcon({ modality }: { modality: string | null }) {
  if (modality === 'delivery') return <ScooterIcon size={14} />
  if (modality === 'pickup') return <StoreIcon size={14} />
  return null
}

interface CustomerCardProps {
  customer: CustomerType
  onClick: () => void
}

function CustomerCard({ customer, onClick }: CustomerCardProps) {
  const modality = modalityLabel(customer.last_modality)
  return (
    <div className={styles.card} onClick={onClick}>
      <span className={styles.avatar}>{initials(customer.name)}</span>
      <div className={styles.cardInfo}>
        <span className={styles.customerName} title={customer.name}>
          {customer.name}
        </span>
        <span className={styles.phone}>{formatPhone(customer.phone)}</span>
        <span className={styles.cardMeta}>
          {modality && (
            <span className={styles.modality}>
              <ModalityIcon modality={customer.last_modality} />
              {modality}
            </span>
          )}
          <span>{timeAgo(customer.last_seen_at)}</span>
        </span>
      </div>
      <span className={styles.totalOrders}>
        {customer.total_orders} reserva{customer.total_orders !== 1 ? 's' : ''}
      </span>
    </div>
  )
}

interface CustomerDialogProps {
  customer: CustomerType
  isDeleting: boolean
  onClose: () => void
  onDelete: (customer: CustomerType) => void
}

function CustomerDialog({ customer, isDeleting, onClose, onDelete }: CustomerDialogProps) {
  const modality = modalityLabel(customer.last_modality)
  return createPortal(
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.dialog} role="dialog" aria-modal="true">
        <div className={styles.dialogHeader}>
          <span className={styles.avatarLarge}>{initials(customer.name)}</span>
          <div className={styles.dialogTitleBlock}>
            <h2 className={styles.dialogTitle}>{customer.name}</h2>
            <span className={styles.dialogSubtitle}>
              {customer.total_orders} reserva{customer.total_orders !== 1 ? 's' : ''} realizada
              {customer.total_orders !== 1 ? 's' : ''}
            </span>
          </div>
          <button className={styles.closeButton} onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className={styles.dialogBody}>
          <div className={styles.section}>
            <span className={styles.label}>Teléfono</span>
            <div className={styles.valueRow}>
              <span className={styles.value}>{formatPhone(customer.phone)}</span>
              <a
                className={styles.waLink}
                href={`https://wa.me/${toWhatsAppNumber(customer.phone)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsAppIcon size={15} /> WhatsApp
              </a>
            </div>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Última modalidad</span>
            <span className={styles.value}>
              {modality ? (
                <span className={styles.modality}>
                  <ModalityIcon modality={customer.last_modality} />
                  {customer.last_modality === 'pickup' ? 'Retiro en local' : modality}
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Última dirección</span>
            <div className={styles.valueRow}>
              <span className={styles.value}>{customer.last_address ?? '—'}</span>
              {customer.last_address && (
                <a
                  className={styles.mapsLink}
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customer.last_address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <PinIcon size={15} /> Ver en Maps
                </a>
              )}
            </div>
          </div>

          {customer.address_history.length > 1 && (
            <div className={styles.section}>
              <span className={styles.label}>Historial de direcciones</span>
              <ul className={styles.addressList}>
                {customer.address_history.map((addr, i) => (
                  <li key={i} className={styles.addressItem}>
                    {addr}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={styles.section}>
            <span className={styles.label}>Promociones por WhatsApp</span>
            <span className={styles.value}>
              {customer.marketing_consent
                ? 'Aceptó recibir novedades y promociones (confirmalo por WhatsApp antes del primer envío)'
                : 'No aceptó (solo contactar por sus reservas)'}
            </span>
          </div>

          <div className={styles.section}>
            <span className={styles.label}>Historial</span>
            <div className={styles.timestamps}>
              <div className={styles.timestampRow}>
                <span className={styles.timestampDot} />
                <span>Primera reserva: {formatDate(customer.first_seen_at)}</span>
              </div>
              <div className={styles.timestampRow}>
                <span className={`${styles.timestampDot} ${styles.timestampDotConfirmed}`} />
                <span>Última reserva: {formatDate(customer.last_seen_at)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.dialogFooter}>
          <button
            className={styles.deleteButton}
            onClick={() => onDelete(customer)}
            disabled={isDeleting}
          >
            <TrashIcon size={16} />
            {isDeleting ? 'Eliminando...' : 'Eliminar cliente'}
          </button>
          <span className={styles.footerSpacer} />
          <button className={styles.closeAction} onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </>,
    document.body
  )
}

function CustomersPage() {
  const deleteCustomer = useDeleteCustomer()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const [promoFilter, setPromoFilter] = useState<PromoFilter>('all')
  const [isExporting, setIsExporting] = useState(false)

  // La búsqueda se hace en la base: se espera a que se deje de tipear
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const customersQuery = useCustomers({
    search: debouncedSearch,
    sort,
    acceptedOnly: promoFilter === 'accepted',
  })
  const { data: counts } = useCustomerCounts()
  const isLoading = customersQuery.isLoading
  const [exportOpen, setExportOpen] = useState(false)
  const exportRef = useRef<HTMLDivElement>(null)
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [customerToDelete, setCustomerToDelete] = useState<CustomerType | null>(null)
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const loadedCustomers = customersQuery.data?.pages.flatMap((page) => page.rows) ?? []
  const filteredCount = customersQuery.data?.pages[0]?.count ?? 0
  const totalCount = counts?.total ?? 0
  const acceptedCount = counts?.accepted ?? 0
  const hasFilters = !!debouncedSearch.trim() || promoFilter === 'accepted'

  // Los errores quedan más tiempo: pueden decir qué reservas hay que cerrar antes
  const showToast = (message: string, isError = false) => {
    setToast({ message, isError })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), isError ? 8000 : 3500)
  }
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    if (!exportOpen) return
    const onDown = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [exportOpen])

  const handleExport = async (acceptedOnly: boolean) => {
    setExportOpen(false)
    setIsExporting(true)
    try {
      const rows = await fetchAllCustomers(acceptedOnly)
      exportToExcel(
        rows,
        acceptedOnly ? 'clientes-aceptan-promociones.xlsx' : 'clientes-antojos-ya.xlsx'
      )
    } catch {
      showToast('No se pudo exportar. Intentá de nuevo.', true)
    } finally {
      setIsExporting(false)
    }
  }

  useEffect(() => {
    if (!selectedCustomerId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !customerToDelete) setSelectedCustomerId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedCustomerId, customerToDelete])

  const handleDeleteConfirm = async () => {
    if (!customerToDelete) return
    const { id } = customerToDelete
    setCustomerToDelete(null)
    try {
      const orders = await deleteCustomer.mutateAsync(id)
      setSelectedCustomerId((current) => (current === id ? null : current))
      showToast(
        orders === 0
          ? 'Cliente eliminado.'
          : `Cliente eliminado. Se borraron sus datos de ${orders} reserva${orders !== 1 ? 's' : ''}.`
      )
    } catch (error) {
      showToast((error as Error).message, true)
    }
  }

  // Filtro, búsqueda y orden ya vienen resueltos desde la base
  const filtered = loadedCustomers

  const selectedCustomer = selectedCustomerId
    ? (loadedCustomers.find((c) => c.id === selectedCustomerId) ?? null)
    : null

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: 'recent', label: 'Recientes' },
    { key: 'orders', label: 'Más reservas' },
    { key: 'name', label: 'Nombre A–Z' },
  ]

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Buscar por nombre o teléfono..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className={styles.chipGroup}>
          <span className={styles.filterLabel}>Ordenar</span>
          {sortOptions.map((o) => (
            <button
              key={o.key}
              type="button"
              className={`${styles.chip} ${sort === o.key ? styles.chipActive : ''}`}
              onClick={() => setSort(o.key)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className={styles.chipGroup}>
          <span className={styles.filterLabel}>Promociones</span>
          <button
            type="button"
            className={`${styles.chip} ${promoFilter === 'all' ? styles.chipActive : ''}`}
            onClick={() => setPromoFilter('all')}
          >
            Todos
          </button>
          <button
            type="button"
            className={`${styles.chip} ${promoFilter === 'accepted' ? styles.chipActive : ''}`}
            onClick={() => setPromoFilter('accepted')}
          >
            Aceptaron ({acceptedCount})
          </button>
        </div>
        <div className={styles.exportWrap} ref={exportRef}>
          <button
            className={styles.exportButton}
            onClick={() => setExportOpen((o) => !o)}
            disabled={totalCount === 0 || isExporting}
            aria-haspopup="menu"
            aria-expanded={exportOpen}
          >
            {isExporting ? 'Exportando...' : 'Exportar Excel'}
          </button>
          {exportOpen && (
            <div className={styles.exportMenu} role="menu">
              <button
                type="button"
                role="menuitem"
                className={styles.exportOption}
                onClick={() => handleExport(false)}
              >
                <span className={styles.exportOptionTitle}>Lista completa</span>
                <span className={styles.exportOptionSub}>{totalCount} clientes</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.exportOption}
                disabled={acceptedCount === 0}
                onClick={() => handleExport(true)}
              >
                <span className={styles.exportOptionTitle}>Solo los que aceptaron promociones</span>
                <span className={styles.exportOptionSub}>{acceptedCount} clientes</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <p className={styles.countText}>
        {hasFilters
          ? `${filteredCount} de ${totalCount} clientes`
          : `${totalCount} cliente${totalCount !== 1 ? 's' : ''} registrados`}
      </p>

      {isLoading ? (
        <p className={styles.loadingText}>Cargando clientes...</p>
      ) : filtered.length === 0 ? (
        <p className={styles.emptyText}>No se encontraron clientes.</p>
      ) : (
        <div className={styles.list}>
          {filtered.map((customer) => (
            <CustomerCard
              key={customer.id}
              customer={customer}
              onClick={() => setSelectedCustomerId(customer.id)}
            />
          ))}
        </div>
      )}

      {customersQuery.hasNextPage && (
        <div className={styles.loadMoreRow}>
          <span className={styles.countText}>
            Mostrando {loadedCustomers.length} de {filteredCount}
          </span>
          <button
            type="button"
            className={styles.chip}
            onClick={() => customersQuery.fetchNextPage()}
            disabled={customersQuery.isFetchingNextPage}
          >
            {customersQuery.isFetchingNextPage ? 'Cargando...' : 'Cargar más'}
          </button>
        </div>
      )}

      {selectedCustomer && (
        <CustomerDialog
          customer={selectedCustomer}
          isDeleting={deleteCustomer.isPending}
          onClose={() => setSelectedCustomerId(null)}
          onDelete={setCustomerToDelete}
        />
      )}

      {toast && (
        <div className={styles.toast} role={toast.isError ? 'alert' : 'status'}>
          {toast.isError ? <AlertIcon size={16} /> : <CheckCircleIcon size={16} />}
          {toast.message}
        </div>
      )}

      {customerToDelete && (
        <ConfirmModal
          title="Eliminar cliente"
          message={`¿Eliminar a ${customerToDelete.name} (${formatPhone(customerToDelete.phone)})? Se borran su ficha y su nombre, teléfono, dirección y notas de las reservas terminadas. Las reservas y sus montos quedan. No se puede deshacer.`}
          confirmLabel="Eliminar"
          isDanger={true}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setCustomerToDelete(null)}
        />
      )}
    </div>
  )
}

export default CustomersPage
