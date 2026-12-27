// Copia de normalizePhone de shared/utils/phone.ts (la función no puede importar de shared/).
// pruebas-sql/telefonos.test.ts controla que coincidan.
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (digits.length > 10) digits = digits.replace(/^549?0*/, '')
  digits = digits
    .replace(/^(11)15(\d{8})$/, '$1$2')
    .replace(/^([23]\d{2})15(\d{7})$/, '$1$2')
    .replace(/^([23]\d{3})15(\d{6})$/, '$1$2')
  const phone = `549${digits}`
  return /^549(11|[23]\d)\d{8}$/.test(phone) ? phone : null
}
