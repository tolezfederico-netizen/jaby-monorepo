// Cuándo se le recordó a cada cliente, para no repetirlo. Queda solo en este
// dispositivo y guarda el id de la reserva: ningún dato personal.
const STORAGE_KEY = 'admin-order-reminders'
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000

function readAll(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, date]) => typeof date === 'string' && !Number.isNaN(Date.parse(date))
      )
    )
  } catch {
    return {}
  }
}

export function getReminderDate(orderId: string): string | null {
  return readAll()[orderId] ?? null
}

/** Anota el recordatorio, descarta los de hace más de 60 días y devuelve la fecha. */
export function saveReminder(orderId: string, now: number = Date.now()): string {
  const date = new Date(now).toISOString()
  const recent = Object.entries(readAll()).filter(([, d]) => now - Date.parse(d) < MAX_AGE_MS)
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...Object.fromEntries(recent), [orderId]: date })
    )
  } catch {
    // Sin almacenamiento disponible: se ve hasta salir de la pantalla
  }
  return date
}
