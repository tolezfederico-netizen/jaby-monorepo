export const ROUNDINGS = [1, 10, 50, 100]
export const MAX_INCREASE = 500
export const MAX_DECREASE = 90

/**
 * Precio con el porcentaje aplicado, al múltiplo más cercano. Al subir, el redondeo nunca lo deja más
 * bajo que antes, ni más alto al bajar.
 *
 * La misma cuenta está en `adjusted_price`, en la base: si cambia una, cambiar la otra. Va en enteros
 * (centavos y centésimos de porcentaje) porque con decimales 7000 × 1,15 da 8049,99…
 */
export function getAdjustedPrice(price: number, percentage: number, rounding: number): number {
  const total = Math.round(price * 100) * Math.round((100 + percentage) * 100)
  const divisor = 1_000_000 * rounding
  const rest = total % divisor
  const rounded = ((total - rest) / divisor + (rest * 2 >= divisor ? 1 : 0)) * rounding
  return percentage > 0 ? Math.max(price, rounded) : Math.min(price, rounded)
}

/** "12,5" → 12.5. Null si no es un número mayor que 0 con hasta dos decimales. */
export function parsePercentage(text: string): number | null {
  const match = /^\d{1,3}([.,]\d{1,2})?$/.test(text.trim())
  const value = match ? Number(text.trim().replace(',', '.')) : 0
  return value > 0 ? value : null
}

/** "+10%" o "−5,5%". */
export function formatPercentage(percentage: number): string {
  return `${percentage < 0 ? '−' : '+'}${Math.abs(percentage).toLocaleString('es-AR')}%`
}

export function formatPrice(price: number): string {
  return `$${price.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`
}
