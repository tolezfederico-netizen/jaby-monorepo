import { normalizePhone } from '@jaby/shared'

const VARIANTS: Record<string, string> = {
  a: '[aáÁ]',
  e: '[eéÉ]',
  i: '[iíÍ]',
  o: '[oóÓ]',
  u: '[uúüÚÜ]',
  n: '[nñÑ]',
}

/** Encuentra "José" escribiendo "jose". Lo que no es letra ni número vale por cualquier signo. */
export function toNamePattern(text: string): string {
  return [...text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')]
    .map((char) => VARIANTS[char] ?? (/[\p{L}\p{N} ]/u.test(char) ? char : '.'))
    .join('')
}

/**
 * Filtro para buscar en todas las reservas: con letras, por nombre; si no, por número o teléfono.
 * Null si todavía es muy poco para buscar.
 */
export function getOrderSearchFilter(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (/\p{L}/u.test(text)) {
    return text.length < 2 ? null : `customer_name.imatch."${toNamePattern(text)}"`
  }
  const digits = text.replace(/\D/g, '')
  if (!digits) return null
  const filters: string[] = []
  // Más largo no entra en order_number y la base lo rechaza
  if (digits.length <= 9) filters.push(`order_number.eq.${Number(digits)}`)
  if (digits.length >= 4) filters.push(`customer_phone.like."%${normalizePhone(text) ?? digits}%"`)
  return filters.join(',')
}
