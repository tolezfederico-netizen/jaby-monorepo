import {
  getScheduleError,
  normalizeCuit,
  normalizePhone,
  PHONE_HELP,
  type WeeklyScheduleType,
} from '@jaby/shared'

/** Qué frena el guardado y, si es de un campo, cuál. */
export interface Failure {
  message: string
  field?: string
}

export type Review<T> = { changes: T } | { failure: Failure }

const fail = (message: string, field?: string) => ({ failure: { message, field } })
const orNull = (text: string) => text.trim() || null
const isClosedAllWeek = (schedule: WeeklyScheduleType) => schedule.every((day) => day.length === 0)

export function reviewName(form: { store_name: string }) {
  const store_name = form.store_name.trim()
  return store_name ? { changes: { store_name } } : fail('Escribí el nombre.', 'store_name')
}

export function reviewBusinessSchedule(business_schedule: WeeklyScheduleType) {
  const error = getScheduleError(business_schedule)
  if (error) return fail(error)
  if (isClosedAllWeek(business_schedule)) {
    return fail('Marcá al menos un día abierto. Para no tomar reservas, pausá la tienda.')
  }
  return { changes: { business_schedule } }
}

export function reviewDeliverySchedule(delivery_schedule: WeeklyScheduleType, isEnabled: boolean) {
  const error = getScheduleError(delivery_schedule)
  if (error) return fail(error)
  if (isEnabled && isClosedAllWeek(delivery_schedule)) {
    return fail('Marcá al menos un día con delivery, o apagalo.')
  }
  return { changes: { delivery_schedule } }
}

/** Con el horario vacío, prenderlo ofrecería un delivery que nunca está abierto. */
export const canEnableDelivery = (schedule: WeeklyScheduleType) => !isClosedAllWeek(schedule)

export function reviewDeliveryCosts(form: { cost: string; minimum: string }) {
  const parse = (text: string) => (text.trim() === '' ? NaN : Number(text))
  const delivery_cost = parse(form.cost)
  const delivery_minimum_order = parse(form.minimum)
  if (!(delivery_cost >= 0)) return fail('Escribí el costo de envío. Con 0, es gratis.', 'cost')
  if (!(delivery_minimum_order >= 0)) {
    return fail('Escribí el monto mínimo. Con 0, no hay mínimo.', 'minimum')
  }
  return { changes: { delivery_cost, delivery_minimum_order } }
}

/** Las zonas con la nueva, o null si está vacía o repetida. */
export function addZone(zones: string[], text: string): string[] | null {
  const zone = text.trim()
  const key = zone.toLowerCase()
  if (!zone || zones.some((item) => item.trim().toLowerCase() === key)) return null
  return [...zones, zone]
}

/** Lo escrito sin tocar "Agregar" también se guarda. */
export function reviewZones(form: { zones: string[]; text: string }) {
  if (!form.text.trim()) return { changes: { delivery_coverage_zones: form.zones } }
  const zones = addZone(form.zones, form.text)
  return zones
    ? { changes: { delivery_coverage_zones: zones } }
    : fail('Esa zona ya está cargada.', 'zone')
}

export interface AlcoholHours {
  isLimited: boolean
  open: string
  close: string
}

export function toAlcoholHours(open?: string | null, close?: string | null): AlcoholHours {
  return open && close
    ? { isLimited: true, open: open.slice(0, 5), close: close.slice(0, 5) }
    : { isLimited: false, open: '', close: '' }
}

export function reviewAlcohol(form: { pickup: AlcoholHours; delivery: AlcoholHours }) {
  const { pickup, delivery } = form
  const limited = [pickup, delivery].filter(({ isLimited }) => isLimited)
  if (limited.some(({ open, close }) => !open || !close)) {
    return fail('Completá desde y hasta qué hora.')
  }
  if (limited.some(({ open, close }) => open === close)) {
    return fail('El inicio y el fin no pueden ser iguales. Si no hay límite, apagalo.')
  }
  return {
    changes: {
      alcohol_pickup_open: pickup.isLimited ? pickup.open : null,
      alcohol_pickup_close: pickup.isLimited ? pickup.close : null,
      alcohol_delivery_open: delivery.isLimited ? delivery.open : null,
      alcohol_delivery_close: delivery.isLimited ? delivery.close : null,
    },
  }
}

export function reviewThreshold(form: { threshold: string }) {
  const low_stock_threshold = Number(form.threshold)
  return Number.isInteger(low_stock_threshold) &&
    low_stock_threshold >= 1 &&
    low_stock_threshold <= 99
    ? { changes: { low_stock_threshold } }
    : fail('Tiene que ser un número entre 1 y 99.', 'threshold')
}

export function reviewContact(form: {
  whatsapp_number: string
  address: string
  neighborhood: string
  municipality: string
}) {
  const whatsapp_number = normalizePhone(form.whatsapp_number)
  if (!whatsapp_number) return fail(`Revisá el WhatsApp. ${PHONE_HELP}`, 'whatsapp_number')
  const address = form.address.trim()
  if (!address) return fail('Escribí la dirección del local.', 'address')
  return {
    changes: {
      whatsapp_number,
      address,
      neighborhood: orNull(form.neighborhood),
      municipality: orNull(form.municipality),
    },
  }
}

/** Acepta el enlace, "instagram.com/tulocal" o "@tulocal". Undefined = no se entiende. */
export function toInstagramUrl(text: string): string | null | undefined {
  const value = text.trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return URL.canParse(value) ? value : undefined
  const user = value.replace(/^(www\.)?instagram\.com\//i, '').replace(/^@|\/$/g, '')
  return /^[\w.]+$/.test(user) ? `https://instagram.com/${user}` : undefined
}

export function reviewSocial(form: { instagram: string; tiktok: string }) {
  const instagram_url = toInstagramUrl(form.instagram)
  if (instagram_url === undefined) {
    return fail('Revisá el Instagram: poné el usuario o el enlace.', 'instagram')
  }
  return { changes: { instagram_url, tiktok_username: orNull(form.tiktok) } }
}

export function reviewOwner(form: {
  legal_name: string
  tax_id: string
  legal_address: string
  contact_email: string
}) {
  const tax_id = normalizeCuit(form.tax_id)
  if (form.tax_id.trim() && !tax_id) return fail('Revisá el CUIT: son 11 números.', 'tax_id')
  return {
    changes: {
      legal_name: orNull(form.legal_name),
      tax_id,
      legal_address: orNull(form.legal_address),
      contact_email: orNull(form.contact_email),
    },
  }
}

export const BANNER_MAX_LENGTH = 120

export function reviewBanner(form: { text: string; is_active: boolean }) {
  const text = orNull(form.text)
  if (form.is_active && !text) return fail('Escribí un mensaje o apagá el banner.', 'text')
  return { changes: { text, is_active: form.is_active } }
}

// La misma regla que controla la base (notification_config.email)
const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

export function reviewNotificationEmail(form: { email: string }) {
  const email = orNull(form.email)
  if (email && !EMAIL_REGEX.test(email)) {
    return fail('Revisá el email: no parece válido.', 'email')
  }
  return { changes: { email } }
}
