import {
  formatClosing,
  formatMoment,
  getDeliveryCut,
  getNextClosing,
  getNextDelivery,
  getNextOpening,
  getPauseEnd,
  isOpenAt,
} from '@jaby/shared'
import type { StoreConfigType } from '@jaby/shared'

export interface StoreState {
  isTakingOrders: boolean
  text: string
}

/**
 * Si la tienda está tomando reservas y hasta cuándo, contando la pausa y el horario del local.
 * `now` sale de getArgentinaNow.
 */
export function getStoreState(
  config: Pick<StoreConfigType, 'is_app_active' | 'reopens_on' | 'business_schedule'>,
  now: number
): StoreState {
  const { business_schedule: schedule } = config

  if (!config.is_app_active) {
    const end = getPauseEnd(schedule, config.reopens_on, now)
    return {
      isTakingOrders: false,
      text:
        end === null ? 'Pausada hasta que la actives' : `Pausada, vuelve ${formatMoment(end, now)}`,
    }
  }

  if (!isOpenAt(schedule, now)) {
    const opening = getNextOpening([schedule], now)
    return {
      isTakingOrders: false,
      text:
        opening === null
          ? 'Cerrada: no tiene horarios cargados'
          : `Cerrada, abre ${formatMoment(opening, now)}`,
    }
  }

  const closing = getNextClosing([schedule], now)
  return {
    isTakingOrders: true,
    text:
      closing === null
        ? 'Tomando reservas'
        : // "a las 23 hs" → "hasta las 23 hs"
          `Tomando reservas hasta ${formatClosing(closing, now).replace(/^a /, '')}`,
  }
}

type DeliveryConfig = Pick<
  StoreConfigType,
  'business_schedule' | 'delivery_enabled' | 'delivery_schedule' | 'delivery_paused_until'
>

/** "El delivery está cortado y vuelve solo mañana a las 18 hs." Null = no está cortado. */
export function getCutText(config: DeliveryConfig, now: number): string | null {
  if (!config.delivery_enabled || getDeliveryCut(config, now) === null) return null
  const next = getNextDelivery(config, now)
  return next === null
    ? 'El delivery está cortado por hoy.'
    : `El delivery está cortado y vuelve solo ${formatMoment(next, now)}.`
}

/** Cómo se puede reservar en este momento, con la tienda tomando reservas. */
export function getModalityText(config: DeliveryConfig, now: number): string {
  if (!config.delivery_enabled) return 'Solo retiro en el local.'
  const cut = getCutText(config, now)
  if (cut) return `Solo retiro. ${cut}`
  const next = getNextDelivery(config, now)
  if (next === now) return 'Retiro y delivery.'
  return next === null
    ? 'Solo retiro: el horario de delivery no coincide con el del local ningún día.'
    : `Solo retiro por ahora. El delivery empieza ${formatMoment(next, now)}.`
}
