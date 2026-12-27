// Para el horario de venta de alcohol, igual todos los días. Los del local y el delivery, que cambian
// según el día, están en shared/utils/schedule.ts. Misma lógica que is_within_hours en la base, en hora
// argentina aunque el dispositivo tenga otra zona horaria.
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
