import type { TimeRangeType, WeeklyScheduleType } from '../types'

// Horarios por día del local y del delivery. La base aplica las mismas reglas: is_open_at es isOpenAt
// e is_valid_schedule es getScheduleError (lo controla pruebas-sql/horarios.test.ts).
//
// Los momentos son minutos en hora argentina, contados desde el 1/1/1970: así no dependen de la zona
// horaria del dispositivo. Se obtienen con getArgentinaNow o dateToMinutes.

export const WEEKDAYS = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const

export const MAX_RANGES_PER_DAY = 2

const DAY = 24 * 60
const TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/

interface Interval {
  start: number
  end: number
}

export function getArgentinaNow(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(now)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0)
  return (
    Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute')) / 60_000
  )
}

/** Las 0 h de un día escrito como AAAA-MM-DD. */
export function dateToMinutes(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 60_000
}

/** Día en la semana, con el lunes en 0. */
function getWeekday(day: number): number {
  return (new Date(day * DAY * 60_000).getUTCDay() + 6) % 7
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function getIntervals(schedule: WeeklyScheduleType, day: number): Interval[] {
  return schedule[getWeekday(day)].map(({ open, close }) => {
    const start = toMinutes(open)
    const end = toMinutes(close)
    return { start: day * DAY + start, end: day * DAY + (end <= start ? end + DAY : end) }
  })
}

export function isOpenAt(schedule: WeeklyScheduleType, at: number): boolean {
  const today = Math.floor(at / DAY)
  return [today - 1, today].some((day) =>
    getIntervals(schedule, day).some(({ start, end }) => at >= start && at < end)
  )
}

function areAllOpen(schedules: WeeklyScheduleType[], at: number): boolean {
  return schedules.every((schedule) => isOpenAt(schedule, at))
}

/** Las aperturas (o los cierres) de la semana que sigue, en orden. */
function getUpcoming(schedules: WeeklyScheduleType[], from: number, edge: 'start' | 'end') {
  const firstDay = Math.floor(from / DAY) - 1
  return Array.from({ length: 9 }, (_, index) => firstDay + index)
    .flatMap((day) => schedules.flatMap((schedule) => getIntervals(schedule, day)))
    .map((interval) => interval[edge])
    .sort((a, b) => a - b)
}

/**
 * Próximo momento, desde `from`, en que abren. Con varios horarios, el primero en que están abiertos
 * todos: el delivery necesita que también esté abierto el local. Null = no abren en toda la semana.
 */
export function getNextOpening(schedules: WeeklyScheduleType[], from: number): number | null {
  return (
    getUpcoming(schedules, from, 'start').find((at) => at >= from && areAllOpen(schedules, at)) ??
    null
  )
}

/** Próximo cierre. Dos franjas pegadas cuentan como una. Null = no cierran en toda la semana. */
export function getNextClosing(schedules: WeeklyScheduleType[], from: number): number | null {
  return (
    getUpcoming(schedules, from, 'end').find((at) => at > from && !areAllOpen(schedules, at)) ??
    null
  )
}

/** "9", "9:30". */
function formatMinutes(minutes: number): string {
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`
}

/** "las 9:30 hs", "la 1 hs". */
function formatClock(minutes: number): string {
  return `${minutes >= 60 && minutes < 120 ? 'la' : 'las'} ${formatMinutes(minutes)} hs`
}

/** "viernes 15/1". */
export function formatDay(at: number): string {
  const date = new Date(at * 60_000)
  const weekday = WEEKDAYS[getWeekday(Math.floor(at / DAY))]
  return `${weekday} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`
}

/** "hoy a las 17 hs", "mañana a las 9 hs", "el viernes a las 9 hs", "el viernes 15/1 a las 9 hs". */
export function formatMoment(at: number, now: number): string {
  const day = Math.floor(at / DAY)
  const daysAhead = day - Math.floor(now / DAY)
  const time = `a ${formatClock(at % DAY)}`
  if (daysAhead === 0) return `hoy ${time}`
  if (daysAhead === 1) return `mañana ${time}`
  if (daysAhead < 7) return `el ${WEEKDAYS[getWeekday(day)]} ${time}`
  return `el ${formatDay(at)} ${time}`
}

/** Para un cierre: "a las 24 hs"; si falta un día o más, "el lunes a las 2 hs". */
export function formatClosing(at: number, now: number): string {
  if (at - now >= DAY) return formatMoment(at, now)
  return `a ${formatClock(at % DAY || DAY)}`
}

/** "9 a 13 y 17 a 20:30 hs". */
export function formatRanges(ranges: TimeRangeType[]): string {
  if (ranges.length === 0) return 'Cerrado'
  if (ranges.length === 1 && ranges[0].open === ranges[0].close) {
    return ranges[0].open === '00:00'
      ? 'Las 24 horas'
      : `24 horas desde ${formatClock(toMinutes(ranges[0].open))}`
  }
  const texts = ranges.map(({ open, close }) => {
    const end = toMinutes(close)
    return `${formatMinutes(toMinutes(open))} a ${formatMinutes(end === 0 ? DAY : end)}`
  })
  return `${texts.join(' y ')} hs`
}

/** El horario del día de `now`: "9 a 13 y 17 a 20:30 hs", "cerrado", "las 24 horas". */
export function getTodayHours(schedule: WeeklyScheduleType, now: number): string {
  return formatRanges(schedule[getWeekday(Math.floor(now / DAY))]).toLowerCase()
}

function getDaysLabel(first: number, last: number): string {
  if (first === 0 && last === WEEKDAYS.length - 1) return 'Todos los días'
  const start = WEEKDAYS[first].charAt(0).toUpperCase() + WEEKDAYS[first].slice(1)
  if (first === last) return start
  return `${start} ${last === first + 1 ? 'y' : 'a'} ${WEEKDAYS[last]}`
}

export interface ScheduleLine {
  days: string
  hours: string
}

/** Junta los días seguidos con el mismo horario: "Lunes a viernes", "9 a 18 hs". */
export function getScheduleLines(schedule: WeeklyScheduleType): ScheduleLine[] {
  const hours = schedule.map(formatRanges)
  const lines: ScheduleLine[] = []
  let first = 0
  for (let day = 1; day <= hours.length; day++) {
    if (hours[day] === hours[first]) continue
    lines.push({ days: getDaysLabel(first, day - 1), hours: hours[first] })
    first = day
  }
  return lines
}

/** Primer problema de un horario, para mostrar al guardar. Null = se puede guardar. */
export function getScheduleError(schedule: WeeklyScheduleType): string | null {
  for (const [day, ranges] of schedule.entries()) {
    const name = getDaysLabel(day, day)
    if (ranges.length > MAX_RANGES_PER_DAY) {
      return `${name}: hasta ${MAX_RANGES_PER_DAY} franjas por día.`
    }
    if (ranges.some(({ open, close }) => !TIME_REGEX.test(open) || !TIME_REGEX.test(close))) {
      return `${name}: completá la apertura y el cierre.`
    }
    if (ranges.length === 2) {
      const [first, second] = ranges
      if (first.open >= first.close) {
        return `${name}: solo la segunda franja puede pasar la medianoche.`
      }
      if (second.open < first.close) {
        return `${name}: la segunda franja tiene que empezar después de que termine la primera.`
      }
      if (second.open === second.close) {
        return `${name}: la apertura y el cierre de la segunda franja no pueden ser iguales.`
      }
    }
  }
  return null
}

/** Días que se pueden elegir para volver de una pausa: de mañana a un año, como AAAA-MM-DD. */
export function getReopenDateLimits(now: number): { min: string; max: string } {
  const toDate = (daysAhead: number) =>
    new Date((now + daysAhead * DAY) * 60_000).toISOString().slice(0, 10)
  return { min: toDate(1), max: toDate(365) }
}

/** Cuándo vuelve a tomar reservas la tienda desactivada. Null = no tiene fecha. */
export function getPauseEnd(
  schedule: WeeklyScheduleType,
  reopensOn: string | null | undefined,
  now: number
): number | null {
  return reopensOn ? getNextOpening([schedule], Math.max(dateToMinutes(reopensOn), now)) : null
}

interface DeliveryHours {
  business_schedule: WeeklyScheduleType
  delivery_schedule: WeeklyScheduleType
  delivery_paused_until?: string | null
}

/** Hasta cuándo está cortado el delivery por hoy. Null = no está cortado. */
export function getDeliveryCut(
  { delivery_paused_until: until }: Pick<DeliveryHours, 'delivery_paused_until'>,
  now: number
): number | null {
  const end = until ? getArgentinaNow(new Date(until)) : null
  return end !== null && end > now ? end : null
}

/** Desde cuándo hay delivery, contando el corte por hoy: puede ser `from` mismo. Null = nunca. */
export function getNextDelivery(config: DeliveryHours, from: number): number | null {
  const schedules = [config.business_schedule, config.delivery_schedule]
  const start = getDeliveryCut(config, from) ?? from
  return areAllOpen(schedules, start) ? start : getNextOpening(schedules, start)
}
