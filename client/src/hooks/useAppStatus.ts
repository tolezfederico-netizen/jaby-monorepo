import {
  formatClosing,
  formatMoment,
  getArgentinaNow,
  getDeliveryCut,
  getNextClosing,
  getNextDelivery,
  getNextOpening,
  getPauseEnd,
  isOpenAt,
} from '@jaby/shared'
import { useMinute } from './useMinute'
import { useStoreConfig } from './useStoreConfig'

export function useAppStatus() {
  const { data: config, isLoading, isError } = useStoreConfig()
  // Vuelve a calcular cuando cambia el minuto, para que abra y cierre a su hora
  useMinute()

  if (isLoading || isError || !config) {
    return {
      isLoading,
      isAppActive: false,
      isStoreOpen: false,
      isDeliveryAvailable: false,
      reopensAt: null,
      closesAt: null,
      deliveryOpensAt: null,
      deliveryClosesAt: null,
      showPrices: true,
      config: null,
    }
  }

  const now = getArgentinaNow()
  const {
    is_app_active: isAppActive,
    business_schedule: business,
    delivery_schedule: delivery,
  } = config
  const isStoreOpen = isOpenAt(business, now)
  // Como en create_order: para el delivery también tiene que estar abierto el local
  const isDeliveryAvailable =
    isAppActive &&
    config.delivery_enabled &&
    getDeliveryCut(config, now) === null &&
    isStoreOpen &&
    isOpenAt(delivery, now)

  // Desactivada, vuelve el día que eligió el dueño; sin fecha, no se sabe cuándo
  const reopening = isAppActive
    ? getNextOpening([business], now)
    : getPauseEnd(business, config.reopens_on, now)
  const deliveryFrom = isAppActive ? now : reopening
  const nextDelivery =
    config.delivery_enabled && deliveryFrom !== null ? getNextDelivery(config, deliveryFrom) : null
  const closing = isAppActive && isStoreOpen ? getNextClosing([business], now) : null
  const deliveryClosing = isDeliveryAvailable ? getNextClosing([business, delivery], now) : null

  return {
    isLoading,
    isAppActive,
    isStoreOpen,
    isDeliveryAvailable,
    /** "mañana a las 9 hs". Null si está abierta o si no se sabe. */
    reopensAt:
      (isAppActive && isStoreOpen) || reopening === null ? null : formatMoment(reopening, now),
    /** "a las 23 hs". Null si está cerrada o no cierra. */
    closesAt: closing === null ? null : formatClosing(closing, now),
    deliveryOpensAt:
      isDeliveryAvailable || nextDelivery === null ? null : formatMoment(nextDelivery, now),
    deliveryClosesAt: deliveryClosing === null ? null : formatClosing(deliveryClosing, now),
    showPrices: config.show_prices,
    config,
  }
}
