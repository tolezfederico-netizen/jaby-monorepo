// Los datos de la persona, solo en su dispositivo y solo si lo marcó al reservar. Ver /privacidad.

export const CUSTOMER_STORAGE_KEY = 'antojos-express-customer'

export interface SavedCustomer {
  name: string
  phoneArea: string
  phoneNumber: string
  /** Vacía si nunca pidió delivery. */
  address: string
}

function isSavedCustomer(value: unknown): value is SavedCustomer {
  if (!value || typeof value !== 'object') return false
  const customer = value as SavedCustomer
  return (
    [customer.name, customer.phoneArea, customer.phoneNumber, customer.address].every(
      (field) => typeof field === 'string'
    ) &&
    customer.name !== '' &&
    customer.phoneNumber !== ''
  )
}

export function readCustomer(): SavedCustomer | null {
  try {
    const stored = window.localStorage.getItem(CUSTOMER_STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : null
    return isSavedCustomer(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveCustomer(customer: SavedCustomer): void {
  try {
    window.localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customer))
  } catch {
    // Sin localStorage la reserva sigue igual: la próxima vez se vuelven a escribir.
  }
}

export function forgetCustomer(): void {
  try {
    window.localStorage.removeItem(CUSTOMER_STORAGE_KEY)
  } catch {
    // Sin localStorage no hay nada guardado.
  }
}
