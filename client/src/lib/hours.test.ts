import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isWithinHours } from './hours'

// Argentina es UTC-3 todo el año.
const atArgentina = (time: string) => vi.setSystemTime(new Date(`2026-12-23T${time}:00-03:00`))

describe('isWithinHours', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('incluye la apertura y excluye el cierre', () => {
    atArgentina('08:59')
    expect(isWithinHours('09:00', '18:00')).toBe(false)
    atArgentina('09:00')
    expect(isWithinHours('09:00', '18:00')).toBe(true)
    atArgentina('17:59')
    expect(isWithinHours('09:00', '18:00')).toBe(true)
    atArgentina('18:00')
    expect(isWithinHours('09:00', '18:00')).toBe(false)
  })

  it('acepta horas con segundos, como las devuelve la base', () => {
    atArgentina('12:00')
    expect(isWithinHours('09:00:00', '18:00:00')).toBe(true)
  })

  it.each([
    ['19:59', false],
    ['20:00', true],
    ['23:59', true],
    ['00:00', true],
    ['01:59', true],
    ['02:00', false],
    ['12:00', false],
  ])('con horario que cruza la medianoche (20 a 02), a las %s da %s', (time, expected) => {
    atArgentina(time)
    expect(isWithinHours('20:00', '02:00')).toBe(expected)
  })

  it('con apertura igual al cierre está siempre abierto', () => {
    atArgentina('03:00')
    expect(isWithinHours('09:00', '09:00')).toBe(true)
  })
})
