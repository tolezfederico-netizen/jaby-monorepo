import { normalizePhone } from './phone'

// Número listo para wa.me: 549 + área + número. Si no se puede llevar a ese formato, los dígitos
// con el código de país de Argentina (54) una sola vez.
export function toWhatsAppNumber(raw: string | null | undefined): string {
  const phone = normalizePhone(raw)
  if (phone) return phone
  const digits = (raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  return digits.startsWith('54') ? digits : `54${digits}`
}
