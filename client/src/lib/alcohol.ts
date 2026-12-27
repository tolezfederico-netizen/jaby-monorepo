import type { CategoryType, OrderModalityType, StoreConfigType } from '@jaby/shared'
import type { CartItem } from '../context/cartReducer'
import { isWithinHours } from './hours'

// Las mismas reglas que create_order. Una categoría sin definir (null) pide ser mayor de 18, pero no
// queda atada al horario de venta de alcohol.

type Categories = Pick<CategoryType, 'id' | 'age_restriction'>[] | undefined

type AlcoholConfig = Pick<
  StoreConfigType,
  | 'alcohol_pickup_open'
  | 'alcohol_pickup_close'
  | 'alcohol_delivery_open'
  | 'alcohol_delivery_close'
>

/** Minutos para pagar online: tienen que entrar en el horario, porque se vende al pagar. */
const ONLINE_PAYMENT_MINUTES = 15

/** Si la tienda vende, o puede vender, alcohol. Sin las categorías a mano, se supone que sí. */
export function sellsAlcohol(categories: Categories): boolean {
  return (
    categories?.some(({ age_restriction }) => (age_restriction ?? 'alcohol') === 'alcohol') ?? true
  )
}

export function isAlcoholic(product: { category_id: string }, categories: Categories): boolean {
  return categories?.find(({ id }) => id === product.category_id)?.age_restriction === 'alcohol'
}

/** Si para reservar esto hay que declarar que se es mayor de 18. */
export function needsAdult(items: CartItem[], categories: Categories): boolean {
  return items.some(
    ({ product }) =>
      categories?.find(({ id }) => id === product.category_id)?.age_restriction !== 'none'
  )
}

/** Horario de venta de alcohol, como HH:MM. Null = sin límite. */
export function getAlcoholHours(
  config: AlcoholConfig | null | undefined,
  modality: OrderModalityType
): { open: string; close: string } | null {
  const open = modality === 'delivery' ? config?.alcohol_delivery_open : config?.alcohol_pickup_open
  const close =
    modality === 'delivery' ? config?.alcohol_delivery_close : config?.alcohol_pickup_close
  return open && close ? { open: open.slice(0, 5), close: close.slice(0, 5) } : null
}

export function canReserveAlcohol(
  config: AlcoholConfig | null | undefined,
  modality: OrderModalityType
): boolean {
  const hours = getAlcoholHours(config, modality)
  return !hours || isWithinHours(hours.open, hours.close)
}

export function canPayAlcoholOnline(
  config: AlcoholConfig | null | undefined,
  modality: OrderModalityType
): boolean {
  const hours = getAlcoholHours(config, modality)
  return (
    !hours ||
    (isWithinHours(hours.open, hours.close) &&
      isWithinHours(hours.open, hours.close, ONLINE_PAYMENT_MINUTES))
  )
}

/** Para el catálogo: desde qué hora se puede reservar alcohol, o null si ya se puede. */
export function getAlcoholReopenTime(
  config: AlcoholConfig | null | undefined,
  isDeliveryAvailable: boolean
): string | null {
  if (canReserveAlcohol(config, 'pickup')) return null
  if (isDeliveryAvailable && canReserveAlcohol(config, 'delivery')) return null
  return getAlcoholHours(config, 'pickup')?.open ?? null
}
