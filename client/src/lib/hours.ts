// Los horarios del local están en hora argentina, aunque el dispositivo tenga otra zona horaria.
// Misma lógica que is_within_hours en la base (tarea 2.3).
function getArgentinaMinutes(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date())
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0) % 24
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0)
  return hour * 60 + minute
}

/** Con `minutesAhead`, si va a estar dentro del horario en esa cantidad de minutos. */
export function isWithinHours(open: string, close: string, minutesAhead = 0): boolean {
  const currentMinutes = (getArgentinaMinutes() + minutesAhead) % (24 * 60)

  const [openH, openM] = open.split(':').map(Number)
  const [closeH, closeM] = close.split(':').map(Number)

  const openMinutes = openH * 60 + openM
  const closeMinutes = closeH * 60 + closeM

  if (closeMinutes <= openMinutes) {
    return currentMinutes >= openMinutes || currentMinutes < closeMinutes
  }

  return currentMinutes >= openMinutes && currentMinutes < closeMinutes
}
