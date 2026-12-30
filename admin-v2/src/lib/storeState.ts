import {
  formatClosing,
  formatMoment,
  getNextClosing,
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
