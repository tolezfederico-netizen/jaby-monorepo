// Teléfonos argentinos como los pide WhatsApp: 549 + código de área (sin 0) + número (sin 15).
export const PHONE_REGEX = /^549(11|[23]\d)\d{8}$/

export const PHONE_HELP = 'Código de área sin 0 y número sin 15 (ej: 11 y 23456789).'

/**
 * Lleva un teléfono a 549 + área + número, sin importar cómo se escribió. Devuelve null si no se
 * puede, sin adivinar dígitos. La misma regla está en supabase/functions/create-order/phone.ts y en
 * la migración 20261223000000: pruebas-sql/telefonos.test.ts controla que las tres coincidan.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (digits.length > 10) digits = digits.replace(/^549?0*/, '')
  // El 15 va después del código de área, que tiene 2, 3 o 4 dígitos
  digits = digits
    .replace(/^(11)15(\d{8})$/, '$1$2')
    .replace(/^([23]\d{2})15(\d{7})$/, '$1$2')
    .replace(/^([23]\d{3})15(\d{6})$/, '$1$2')
  const phone = `549${digits}`
  return PHONE_REGEX.test(phone) ? phone : null
}

/**
 * Para mostrar: +54 9 11 2345-6789. Fuera de Buenos Aires no se separa el código de área, porque
 * hay códigos de 3 dígitos que son el comienzo de otros de 4 (348 y 3489).
 */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone || !PHONE_REGEX.test(phone)) return phone ?? ''
  const local = phone.slice(3)
  const start = local.startsWith('11') ? `11 ${local.slice(2, 6)}` : local.slice(0, 6)
  return `+54 9 ${start}-${local.slice(6)}`
}
