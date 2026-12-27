import { useState, useEffect } from 'react'
import { useStoreConfig, useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { useBanner, useUpdateBanner } from '../hooks/useBanner'
import { useCategories } from '../hooks/useCategories'
import ConfirmModal from '../components/ConfirmModal'
import CoverageZoneModal from '../components/CoverageZoneModal'
import LogoField from '../components/LogoField'
import NotificationsSection from '../components/NotificationsSection'
import ScheduleEditor from '../components/ScheduleEditor'
import {
  CheckCircleIcon,
  ChatIcon,
  ClockIcon,
  CloseIcon,
  PlusIcon,
  ProductsIcon,
  ScooterIcon,
  StoreIcon,
  AlertIcon,
} from '../components/icons'
import {
  formatCuit,
  getDistanceSale,
  getScheduleError,
  normalizeCuit,
  normalizePhone,
  PHONE_HELP,
} from '@jaby/shared'
import type { WeeklyScheduleType } from '@jaby/shared'
import styles from './SettingsPage.module.css'

/** Mientras no llega la configuración. */
const CLOSED_WEEK: WeeklyScheduleType = Array.from({ length: 7 }, () => [])

const MIDNIGHT_HINT =
  'Si cerrás después de la medianoche, cargalo en el día en que abrís: viernes de 20:00 a 02:00.'

// ─── Store Info Section ───────────────────────────────────────────────────────

interface StoreInfoForm {
  store_name: string
  address: string
  whatsapp_number: string
  business_schedule: WeeklyScheduleType
  show_prices: boolean
  instagram_url: string
  tiktok_username: string
  neighborhood: string
  municipality: string
}

function StoreInfoSection() {
  const { data: config, isLoading } = useStoreConfig()
  const updateConfig = useUpdateStoreConfig()

  const [form, setForm] = useState<StoreInfoForm>({
    store_name: '',
    address: '',
    whatsapp_number: '',
    business_schedule: CLOSED_WEEK,
    show_prices: true,
    instagram_url: '',
    tiktok_username: '',
    neighborhood: '',
    municipality: '',
  })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!config) return
    setForm({
      store_name: config.store_name,
      address: config.address,
      whatsapp_number: config.whatsapp_number,
      business_schedule: config.business_schedule,
      show_prices: config.show_prices,
      instagram_url: config.instagram_url ?? '',
      tiktok_username: config.tiktok_username ?? '',
      neighborhood: config.neighborhood ?? '',
      municipality: config.municipality ?? '',
    })
  }, [config])

  const handleField = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setSaved(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)

    const whatsappNumber = normalizePhone(form.whatsapp_number)
    if (!whatsappNumber) {
      setError(`Revisá el WhatsApp. ${PHONE_HELP}`)
      return
    }

    const scheduleError = getScheduleError(form.business_schedule)
    if (scheduleError) {
      setError(scheduleError)
      return
    }
    if (form.business_schedule.every((ranges) => ranges.length === 0)) {
      setError(
        'Marcá al menos un día abierto. Para no tomar reservas, desactivá la tienda en el Dashboard.'
      )
      return
    }

    const payload = {
      store_name: form.store_name.trim(),
      address: form.address.trim(),
      whatsapp_number: whatsappNumber,
      business_schedule: form.business_schedule,
      show_prices: form.show_prices,
      instagram_url: form.instagram_url.trim(),
      tiktok_username: form.tiktok_username.trim() || null,
      neighborhood: form.neighborhood.trim() || null,
      municipality: form.municipality.trim() || null,
    }

    try {
      await updateConfig.mutateAsync(payload)
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  if (isLoading) return <p className={styles.loadingText}>Cargando...</p>

  const busy = updateConfig.isPending

  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <span className={styles.sectionIcon}>
          <StoreIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Información del local</h2>
          <p className={styles.sectionDesc}>
            Se muestra en la tienda y en el banner de información.
          </p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.formBody}>
          <LogoField logoUrl={config?.logo_url ?? null} />

          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label}>Nombre del local</label>
              <input
                name="store_name"
                value={form.store_name}
                onChange={handleField}
                className={styles.input}
                required
                disabled={busy}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>WhatsApp</label>
              <input
                name="whatsapp_number"
                value={form.whatsapp_number}
                onChange={handleField}
                className={styles.input}
                placeholder="11 2345-6789"
                required
                disabled={busy}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Dirección</label>
            <input
              name="address"
              value={form.address}
              onChange={handleField}
              className={styles.input}
              required
              disabled={busy}
            />
          </div>

          <div className={`${styles.fieldRow} ${styles.fieldRowCompact}`}>
            <div className={styles.field}>
              <label className={styles.label}>Barrio</label>
              <input
                name="neighborhood"
                value={form.neighborhood}
                onChange={handleField}
                className={styles.input}
                disabled={busy}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Municipio</label>
              <input
                name="municipality"
                value={form.municipality}
                onChange={handleField}
                className={styles.input}
                disabled={busy}
              />
            </div>
          </div>

          <div className={styles.group}>
            <span className={styles.groupTitle}>
              <ClockIcon size={14} /> Horario de atención
            </span>
            <span className={styles.hint}>{MIDNIGHT_HINT}</span>
            <ScheduleEditor
              name="Horario de atención"
              schedule={form.business_schedule}
              onChange={(business_schedule) => {
                setForm((prev) => ({ ...prev, business_schedule }))
                setSaved(false)
              }}
              disabled={busy}
            />
          </div>

          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label}>Instagram</label>
              <input
                name="instagram_url"
                type="url"
                value={form.instagram_url}
                onChange={handleField}
                className={styles.input}
                placeholder="https://instagram.com/tulocal"
                required
                disabled={busy}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Usuario de TikTok</label>
              <input
                name="tiktok_username"
                value={form.tiktok_username}
                onChange={handleField}
                className={styles.input}
                placeholder="@tulocal"
                disabled={busy}
              />
            </div>
          </div>

          <label className={styles.toggleRow}>
            <span>
              <strong>Mostrar precios en el catálogo público</strong>
              <small>Si lo desactivás, los clientes no ven los precios.</small>
            </span>
            <input
              name="show_prices"
              type="checkbox"
              className={styles.switch}
              checked={form.show_prices}
              onChange={handleField}
              disabled={busy}
            />
          </label>
        </div>

        <div className={`${styles.formFooter} ${styles.footerLeft}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ─── Owner Section ────────────────────────────────────────────────────────────

/** Datos que la ley pide mostrar en la tienda (Resolución 270/2020). */
function OwnerSection() {
  const { data: config, isLoading } = useStoreConfig()
  const updateConfig = useUpdateStoreConfig()

  const [form, setForm] = useState({
    legal_name: '',
    tax_id: '',
    legal_address: '',
    contact_email: '',
  })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!config) return
    setForm({
      legal_name: config.legal_name ?? '',
      tax_id: config.tax_id ? formatCuit(config.tax_id) : '',
      legal_address: config.legal_address ?? '',
      contact_email: config.contact_email ?? '',
    })
  }, [config])

  const handleField = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    setSaved(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)

    const taxId = normalizeCuit(form.tax_id)
    if (form.tax_id.trim() && !taxId) {
      setError('Revisá el CUIT: son 11 números.')
      return
    }

    try {
      await updateConfig.mutateAsync({
        legal_name: form.legal_name.trim() || null,
        tax_id: taxId,
        legal_address: form.legal_address.trim() || null,
        contact_email: form.contact_email.trim() || null,
      })
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  if (isLoading) return <p className={styles.loadingText}>Cargando...</p>

  const busy = updateConfig.isPending
  const isMissing =
    getDistanceSale(config).applies &&
    !(config?.legal_name && config.tax_id && config.legal_address)

  return (
    <section className={`${styles.section} ${styles.sectionWide}`}>
      <header className={`${styles.sectionHeader} ${styles.headerCenter}`}>
        <span className={styles.sectionIcon}>
          <StoreIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Datos del titular</h2>
          <p className={styles.sectionDesc}>Se muestran en la tienda, al pie y en los Términos.</p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.formBody}>
          {isMissing && (
            <span className={styles.hint} role="status">
              Con delivery o pago online, la ley pide mostrar razón social, CUIT y domicilio.
            </span>
          )}
          <div className={styles.fieldRow}>
            <label className={styles.field}>
              <span className={styles.label}>Nombre o razón social</span>
              <input
                name="legal_name"
                value={form.legal_name}
                onChange={handleField}
                className={styles.input}
                maxLength={160}
                disabled={busy}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>CUIT</span>
              <input
                name="tax_id"
                value={form.tax_id}
                onChange={handleField}
                className={styles.input}
                inputMode="numeric"
                placeholder="20-12345678-9"
                maxLength={15}
                disabled={busy}
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Domicilio</span>
            <input
              name="legal_address"
              value={form.legal_address}
              onChange={handleField}
              className={styles.input}
              maxLength={200}
              disabled={busy}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Correo de atención (opcional)</span>
            <input
              name="contact_email"
              type="email"
              value={form.contact_email}
              onChange={handleField}
              className={styles.input}
              maxLength={254}
              disabled={busy}
            />
          </label>
        </div>

        <div className={`${styles.formFooter} ${styles.footerCenter}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ─── Delivery Section ─────────────────────────────────────────────────────────

interface DeliveryForm {
  is_enabled: boolean
  delivery_schedule: WeeklyScheduleType
  cost: string
  minimum_order: string
  coverage_zones: string[]
}

function DeliverySection() {
  const { data: config, isLoading } = useStoreConfig()
  const updateConfig = useUpdateStoreConfig()

  const [form, setForm] = useState<DeliveryForm>({
    is_enabled: false,
    delivery_schedule: CLOSED_WEEK,
    cost: '0',
    minimum_order: '0',
    coverage_zones: [],
  })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isZoneModalOpen, setIsZoneModalOpen] = useState(false)
  const [zoneToDelete, setZoneToDelete] = useState<string | null>(null)

  useEffect(() => {
    if (!config) return
    setForm({
      is_enabled: config.delivery_enabled,
      delivery_schedule: config.delivery_schedule,
      cost: String(config.delivery_cost),
      minimum_order: String(config.delivery_minimum_order),
      coverage_zones: config.delivery_coverage_zones,
    })
  }, [config])

  const handleField = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setSaved(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)

    const scheduleError = getScheduleError(form.delivery_schedule)
    if (scheduleError) {
      setError(scheduleError)
      return
    }
    if (form.is_enabled && form.delivery_schedule.every((ranges) => ranges.length === 0)) {
      setError('Marcá al menos un día con delivery, o apagalo.')
      return
    }

    const payload = {
      delivery_enabled: form.is_enabled,
      delivery_schedule: form.delivery_schedule,
      delivery_cost: Number(form.cost),
      delivery_minimum_order: Number(form.minimum_order),
      delivery_coverage_zones: form.coverage_zones,
    }

    try {
      await updateConfig.mutateAsync(payload)
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  if (isLoading) return <p className={styles.loadingText}>Cargando...</p>

  const handleAddZone = (zone: string) => {
    setForm((prev) => ({
      ...prev,
      coverage_zones: [...prev.coverage_zones, zone],
    }))
    setSaved(false)
  }

  const handleDeleteZone = () => {
    if (!zoneToDelete) return
    setForm((prev) => ({
      ...prev,
      coverage_zones: prev.coverage_zones.filter((zone) => zone !== zoneToDelete),
    }))
    setZoneToDelete(null)
    setSaved(false)
  }

  const busy = updateConfig.isPending

  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <span className={styles.sectionIcon}>
          <ScooterIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Delivery</h2>
          <p className={styles.sectionDesc}>Horarios, costos y zonas donde llegás.</p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.formBody}>
          <label className={styles.toggleRow}>
            <span>
              <strong>Habilitar delivery</strong>
              <small>Si está apagado, la tienda solo ofrece retiro en el local.</small>
            </span>
            <input
              name="is_enabled"
              type="checkbox"
              className={styles.switch}
              checked={form.is_enabled}
              onChange={handleField}
              disabled={busy}
            />
          </label>

          <div className={`${styles.deliveryFields} ${form.is_enabled ? '' : styles.dimmed}`}>
            <div className={styles.group}>
              <span className={styles.groupTitle}>
                <ClockIcon size={14} /> Horario de delivery
              </span>
              <span className={styles.hint}>
                El local también tiene que estar abierto: fuera de su horario no entra ninguna
                reserva.
              </span>
              <ScheduleEditor
                name="Horario de delivery"
                schedule={form.delivery_schedule}
                onChange={(delivery_schedule) => {
                  setForm((prev) => ({ ...prev, delivery_schedule }))
                  setSaved(false)
                }}
                disabled={busy}
              />
            </div>

            <div className={`${styles.fieldRow} ${styles.fieldRowCompact}`}>
              <div className={styles.field}>
                <label className={styles.label}>Costo de envío</label>
                <div className={styles.moneyInput}>
                  <span>$</span>
                  <input
                    name="cost"
                    type="number"
                    min="0"
                    value={form.cost}
                    onChange={handleField}
                    required
                    disabled={busy}
                  />
                </div>
              </div>
              <div className={styles.field}>
                <label className={styles.label}>Monto mínimo</label>
                <div className={styles.moneyInput}>
                  <span>$</span>
                  <input
                    name="minimum_order"
                    type="number"
                    min="0"
                    value={form.minimum_order}
                    onChange={handleField}
                    required
                    disabled={busy}
                  />
                </div>
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.label}>Zonas de cobertura</label>
              <div className={styles.coverageZonesList}>
                {form.coverage_zones.map((zone) => (
                  <span key={zone} className={styles.coverageZoneTag}>
                    {zone}
                    <button
                      type="button"
                      className={styles.coverageZoneRemove}
                      onClick={() => setZoneToDelete(zone)}
                      disabled={busy}
                      aria-label={`Eliminar zona ${zone}`}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  className={styles.addZoneButton}
                  onClick={() => setIsZoneModalOpen(true)}
                  disabled={busy}
                >
                  <PlusIcon size={13} /> Agregar zona
                </button>
              </div>
              <span className={styles.hint}>
                {form.coverage_zones.length === 0
                  ? 'Sin zonas cargadas: se envía a cualquier zona.'
                  : 'Dejá vacío si no querés restringir por zona.'}
              </span>
            </div>
          </div>
        </div>

        <div className={`${styles.formFooter} ${styles.footerRight}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>

      {isZoneModalOpen && (
        <CoverageZoneModal
          existingZones={form.coverage_zones}
          isSaving={updateConfig.isPending}
          onConfirm={handleAddZone}
          onClose={() => setIsZoneModalOpen(false)}
        />
      )}

      {zoneToDelete && (
        <ConfirmModal
          title="Eliminar zona de cobertura"
          message={`¿Eliminar "${zoneToDelete}" de las zonas de cobertura?`}
          confirmLabel="Eliminar"
          isDanger={true}
          onConfirm={handleDeleteZone}
          onCancel={() => setZoneToDelete(null)}
        />
      )}
    </section>
  )
}

// ─── Banner Section ───────────────────────────────────────────────────────────

const BANNER_MAX_LENGTH = 120

function BannerSection() {
  const { data: banner, isLoading } = useBanner()
  const updateBanner = useUpdateBanner()

  const [text, setText] = useState('')
  const [isActive, setIsActive] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (banner === undefined) return
    setText(banner?.text ?? '')
    setIsActive(banner?.is_active ?? false)
  }, [banner])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)

    const trimmed = text.trim()
    if (isActive && !trimmed) {
      setError('Escribí un mensaje o desactivá el banner.')
      return
    }

    try {
      await updateBanner.mutateAsync({ text: trimmed || null, is_active: isActive })
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  if (isLoading) return <p className={styles.loadingText}>Cargando...</p>

  const busy = updateBanner.isPending
  const previewText = text.trim()

  return (
    <section className={`${styles.section} ${styles.sectionWide}`}>
      <header className={`${styles.sectionHeader} ${styles.headerCenter}`}>
        <span className={styles.sectionIcon}>
          <ChatIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Banner promocional</h2>
          <p className={styles.sectionDesc}>Mensaje destacado arriba del catálogo de la tienda.</p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={`${styles.formBody} ${styles.bannerBody}`}>
          <div className={styles.bannerControls}>
            <label className={styles.toggleRow}>
              <span>
                <strong>Mostrar banner</strong>
                <small>Si está apagado, la tienda no muestra ningún mensaje.</small>
              </span>
              <input
                type="checkbox"
                className={styles.switch}
                checked={isActive}
                onChange={(e) => {
                  setIsActive(e.target.checked)
                  setSaved(false)
                }}
                disabled={busy}
              />
            </label>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="banner-text">
                Mensaje
              </label>
              <input
                id="banner-text"
                className={styles.input}
                value={text}
                maxLength={BANNER_MAX_LENGTH}
                onChange={(e) => {
                  setText(e.target.value)
                  setSaved(false)
                }}
                placeholder="Ej: ¡2x1 solo por hoy!"
                disabled={busy}
              />
              <span className={styles.hint}>
                {text.length}/{BANNER_MAX_LENGTH} caracteres
              </span>
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Así se ve en la tienda</span>
            <div
              className={`${styles.bannerPreview} ${isActive && previewText ? '' : styles.bannerPreviewOff}`}
            >
              {previewText || 'Tu mensaje va a aparecer acá'}
            </div>
            {!isActive && (
              <span className={styles.hint}>El banner está apagado: los clientes no lo ven.</span>
            )}
          </div>
        </div>

        <div className={`${styles.formFooter} ${styles.footerCenter}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ─── Alcohol Section ──────────────────────────────────────────────────────────

const ALCOHOL_MODALITIES = [
  { key: 'pickup', title: 'Limitar el retiro en el local' },
  { key: 'delivery', title: 'Limitar el delivery' },
] as const

interface AlcoholHours {
  enabled: boolean
  open: string
  close: string
}

const NO_ALCOHOL_HOURS: AlcoholHours = { enabled: false, open: '', close: '' }

function toAlcoholHours(open?: string | null, close?: string | null): AlcoholHours {
  return open && close
    ? { enabled: true, open: open.slice(0, 5), close: close.slice(0, 5) }
    : NO_ALCOHOL_HOURS
}

function AlcoholSection() {
  const { data: config, isLoading } = useStoreConfig()
  const { data: categories } = useCategories()
  const updateConfig = useUpdateStoreConfig()

  const [form, setForm] = useState({ pickup: NO_ALCOHOL_HOURS, delivery: NO_ALCOHOL_HOURS })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!config) return
    setForm({
      pickup: toAlcoholHours(config.alcohol_pickup_open, config.alcohol_pickup_close),
      delivery: toAlcoholHours(config.alcohol_delivery_open, config.alcohol_delivery_close),
    })
  }, [config])

  const setHours = (key: 'pickup' | 'delivery', changes: Partial<AlcoholHours>) => {
    setForm((prev) => ({ ...prev, [key]: { ...prev[key], ...changes } }))
    setSaved(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)

    const { pickup, delivery } = form
    if ([pickup, delivery].some(({ enabled, open, close }) => enabled && open === close)) {
      setError('El inicio y el fin no pueden ser iguales. Si no hay límite, apagalo.')
      return
    }

    try {
      await updateConfig.mutateAsync({
        alcohol_pickup_open: pickup.enabled ? pickup.open : null,
        alcohol_pickup_close: pickup.enabled ? pickup.close : null,
        alcohol_delivery_open: delivery.enabled ? delivery.open : null,
        alcohol_delivery_close: delivery.enabled ? delivery.close : null,
      })
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  // Un comercio sin alcohol no necesita esta tarjeta
  if (isLoading || !categories?.some((c) => (c.age_restriction ?? 'alcohol') === 'alcohol'))
    return null

  const busy = updateConfig.isPending
  const undefinedCount = categories.filter((c) => !c.age_restriction).length

  return (
    <section className={`${styles.section} ${styles.sectionWide}`}>
      <header className={`${styles.sectionHeader} ${styles.headerCenter}`}>
        <span className={styles.sectionIcon}>
          <ClockIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Horario de venta de alcohol</h2>
          <p className={styles.sectionDesc}>
            Fuera de este horario, la tienda no deja reservar bebidas alcohólicas.
          </p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.formBody}>
          <span className={styles.hint}>
            El horario permitido depende de tu localidad y puede cambiar en verano: confirmalo en tu
            municipio y actualizalo acá.
          </span>
          {undefinedCount > 0 && (
            <span className={styles.hint} role="status">
              Se aplica solo a las categorías marcadas con alcohol.{' '}
              {undefinedCount === 1
                ? 'Hay 1 sin definir: marcala'
                : `Hay ${undefinedCount} sin definir: marcalas`}{' '}
              en Categorías.
            </span>
          )}
          {ALCOHOL_MODALITIES.map(({ key, title }) => (
            <div key={key} className={styles.group}>
              <label className={styles.toggleRow}>
                <span>
                  <strong>{title}</strong>
                  <small>Si está apagado, no hay límite de horario.</small>
                </span>
                <input
                  type="checkbox"
                  className={styles.switch}
                  checked={form[key].enabled}
                  onChange={(e) => setHours(key, { enabled: e.target.checked })}
                  disabled={busy}
                />
              </label>
              {form[key].enabled && (
                <div className={`${styles.fieldRow} ${styles.fieldRowCompact}`}>
                  <label className={styles.field}>
                    <span className={styles.label}>Desde</span>
                    <input
                      type="time"
                      value={form[key].open}
                      onChange={(e) => setHours(key, { open: e.target.value })}
                      className={styles.input}
                      required
                      disabled={busy}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>Hasta</span>
                    <input
                      type="time"
                      value={form[key].close}
                      onChange={(e) => setHours(key, { close: e.target.value })}
                      className={styles.input}
                      required
                      disabled={busy}
                    />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className={`${styles.formFooter} ${styles.footerCenter}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={busy}>
            {busy ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ─── Stock Section ────────────────────────────────────────────────────────────

function StockSection() {
  const { data: config, isLoading } = useStoreConfig()
  const updateConfig = useUpdateStoreConfig()

  const [threshold, setThreshold] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (config) setThreshold(String(config.low_stock_threshold))
  }, [config])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaved(false)
    try {
      await updateConfig.mutateAsync({ low_stock_threshold: Number(threshold) })
      setSaved(true)
    } catch {
      setError('Error al guardar. Intentá de nuevo.')
    }
  }

  if (isLoading) return null

  return (
    <section className={`${styles.section} ${styles.sectionWide}`}>
      <header className={`${styles.sectionHeader} ${styles.headerCenter}`}>
        <span className={styles.sectionIcon}>
          <ProductsIcon size={20} />
        </span>
        <div>
          <h2 className={styles.sectionTitle}>Stock bajo</h2>
          <p className={styles.sectionDesc}>
            Solo para los productos con stock cargado, en Productos.
          </p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.formBody}>
          <label className={styles.field}>
            <span className={styles.label}>Avisar cuando queden</span>
            <input
              type="number"
              min="1"
              max="99"
              step="1"
              value={threshold}
              onChange={(e) => {
                setThreshold(e.target.value)
                setSaved(false)
              }}
              className={styles.input}
              required
              disabled={updateConfig.isPending}
            />
            <span className={styles.hint}>
              Con esa cantidad o menos, el inicio te avisa y la tienda muestra “Últimas unidades”.
            </span>
          </label>
        </div>

        <div className={`${styles.formFooter} ${styles.footerCenter}`}>
          <div className={styles.status}>
            {error && (
              <span className={styles.errorText} role="alert">
                <AlertIcon size={16} />
                {error}
              </span>
            )}
            {saved && (
              <span className={styles.successText}>
                <CheckCircleIcon size={16} />
                Cambios guardados
              </span>
            )}
          </div>
          <button type="submit" className={styles.saveButton} disabled={updateConfig.isPending}>
            {updateConfig.isPending ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </section>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function SettingsPage() {
  return (
    <div className={styles.page}>
      <StoreInfoSection />
      <DeliverySection />
      <AlcoholSection />
      <StockSection />
      <OwnerSection />
      <NotificationsSection />
      <BannerSection />
    </div>
  )
}

export default SettingsPage
