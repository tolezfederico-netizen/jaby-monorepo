import { describe, expect, it } from 'vitest'
import { getBucketLabel, getPeriod, getPeriodRange } from './reports'

describe('períodos de los reportes', () => {
  // 1 de enero a las 02:00 UTC: en Argentina todavía es 31 de diciembre
  const now = new Date('2027-01-01T02:00:00Z')

  it('usa el día de Argentina', () => {
    expect(getPeriodRange('7d', now)).toEqual({ from: '2026-12-25', to: '2026-12-31' })
    expect(getPeriodRange('30d', now)).toEqual({ from: '2026-12-02', to: '2026-12-31' })
    expect(getPeriodRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('cruza meses y años', () => {
    const march = new Date('2027-03-15T12:00:00Z')
    expect(getPeriodRange('last_month', march)).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(getPeriodRange('year', march)).toEqual({ from: '2026-04-01', to: '2027-03-15' })
  })

  it('sale de la dirección', () => {
    expect(getPeriod('mes-pasado')).toBe('last_month')
    expect(getPeriod('otro')).toBe('30d')
    expect(getPeriod(null)).toBe('30d')
  })

  it('nombra las barras por día o por mes', () => {
    expect(getBucketLabel('2026-12-05', 'day')).toEqual({ short: '5/12', long: '5 dic' })
    expect(getBucketLabel('2026-12-01', 'month')).toEqual({ short: 'dic', long: 'dic 2026' })
  })
})
