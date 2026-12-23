import { useStoreConfig } from './useStoreConfig'
import { isWithinHours } from '../lib/hours'

export function useAppStatus() {
  const { data: config, isLoading, isError } = useStoreConfig()

  if (isLoading || isError || !config) {
    return {
      isLoading,
      isAppActive: false,
      isStoreOpen: false,
      isDeliveryAvailable: false,
      reopenTime: null,
      showPrices: true,
      config: null,
    }
  }

  const isAppActive = config.is_app_active

  const isStoreOpen = isWithinHours(config.business_hours_open, config.business_hours_close)

  const isDeliveryAvailable =
    config.delivery_enabled &&
    isWithinHours(config.delivery_hours_open, config.delivery_hours_close)

  const reopenTime = !isStoreOpen ? config.business_hours_open.slice(0, 5) : null

  return {
    isLoading,
    isAppActive,
    isStoreOpen,
    isDeliveryAvailable,
    reopenTime,
    showPrices: config.show_prices,
    config,
  }
}
