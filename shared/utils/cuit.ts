/** CUIT o CUIL argentino. La base guarda los 11 dígitos sin guiones. */

const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]

/** Los 11 dígitos, o null si no es un CUIT válido (incluye el dígito verificador). */
export function normalizeCuit(value: string | null | undefined): string | null {
  const text = (value ?? '').trim()
  if (!/^[\d\s.-]+$/.test(text)) return null
  const digits = text.replace(/\D/g, '')
  if (digits.length !== 11) return null

  const sum = WEIGHTS.reduce((total, weight, index) => total + weight * Number(digits[index]), 0)
  // Con resto 10 ese número no existe: se emite con otro prefijo
  const check = (11 - (sum % 11)) % 11
  return check === Number(digits[10]) ? digits : null
}

/** 20-12345678-6. Lo que no tenga 11 dígitos se muestra como está. */
export function formatCuit(value: string): string {
  return /^\d{11}$/.test(value)
    ? `${value.slice(0, 2)}-${value.slice(2, 10)}-${value.slice(10)}`
    : value
}
