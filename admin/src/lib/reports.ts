import { getArgentinaNow } from '@jaby/shared'

export const PERIODS = [
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
  { key: 'month', label: 'Este mes' },
  { key: 'last_month', label: 'Mes pasado' },
  { key: 'year', label: '12 meses' },
] as const

export type PeriodKey = (typeof PERIODS)[number]['key']

/** Los dos extremos incluidos, como AAAA-MM-DD, con los días de Argentina. */
export function getPeriodRange(key: PeriodKey, now = new Date()): { from: string; to: string } {
  const today = new Date(getArgentinaNow(now) * 60_000)
  const year = today.getUTCFullYear()
  const month = today.getUTCMonth()
  const day = today.getUTCDate()
  // Date.UTC acomoda solo los días y meses que se pasan de rango
  const at = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)

  switch (key) {
    case '7d':
      return { from: at(year, month, day - 6), to: at(year, month, day) }
    case '30d':
      return { from: at(year, month, day - 29), to: at(year, month, day) }
    case 'month':
      return { from: at(year, month, 1), to: at(year, month, day) }
    case 'last_month':
      return { from: at(year, month - 1, 1), to: at(year, month, 0) }
    case 'year':
      return { from: at(year, month - 11, 1), to: at(year, month, day) }
  }
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Etiqueta del eje y texto completo de una barra. */
export function getBucketLabel(period: string, grouping: 'day' | 'month') {
  const [year, month, day] = period.split('-').map(Number)
  const name = MONTHS[month - 1]
  return grouping === 'day'
    ? { short: `${day}/${month}`, long: `${day} ${name}` }
    : { short: name, long: `${name} ${year}` }
}
