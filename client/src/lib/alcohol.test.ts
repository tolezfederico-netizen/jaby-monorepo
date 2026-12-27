import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CategoryType, ProductType } from '@jaby/shared'
import {
  canPayAlcoholOnline,
  canReserveAlcohol,
  getAlcoholHours,
  getAlcoholReopenTime,
  isAlcoholic,
  needsAdult,
  sellsAlcohol,
} from './alcohol'

const atArgentina = (time: string) => vi.setSystemTime(new Date(`2026-12-27T${time}:00-03:00`))

const CATEGORIES: Pick<CategoryType, 'id' | 'age_restriction'>[] = [
  { id: 'cervezas', age_restriction: 'alcohol' },
  { id: 'cigarrillos', age_restriction: 'adults' },
  { id: 'galletitas', age_restriction: 'none' },
  { id: 'sin-definir', age_restriction: null },
]
const item = (category_id: string) => ({
  product: { id: category_id, name: category_id, category_id } as ProductType,
  quantity: 1,
})

const SIN_LIMITE = {
  alcohol_pickup_open: null,
  alcohol_pickup_close: null,
  alcohol_delivery_open: null,
  alcohol_delivery_close: null,
}
const CONFIG = {
  alcohol_pickup_open: '10:00:00',
  alcohol_pickup_close: '21:00:00',
  alcohol_delivery_open: '20:00:00',
  alcohol_delivery_close: '02:00:00',
}

describe('mayoría de edad', () => {
  it('la pide con alcohol, con otro producto para mayores o con una categoría sin definir', () => {
    expect(needsAdult([item('galletitas')], CATEGORIES)).toBe(false)
    expect(needsAdult([item('galletitas'), item('cervezas')], CATEGORIES)).toBe(true)
    expect(needsAdult([item('cigarrillos')], CATEGORIES)).toBe(true)
    expect(needsAdult([item('sin-definir')], CATEGORIES)).toBe(true)
  })

  it('ante la duda la pide: sin categorías cargadas, sin esa categoría o sin la columna', () => {
    expect(needsAdult([item('galletitas')], undefined)).toBe(true)
    expect(needsAdult([item('borrada')], CATEGORIES)).toBe(true)
    expect(needsAdult([item('vieja')], [{ id: 'vieja' }])).toBe(true)
  })

  it('la tienda vende alcohol si alguna categoría tiene o está sin definir', () => {
    expect(sellsAlcohol(CATEGORIES)).toBe(true)
    expect(sellsAlcohol([{ id: 'a', age_restriction: null }])).toBe(true)
    expect(
      sellsAlcohol([
        { id: 'a', age_restriction: 'none' },
        { id: 'b', age_restriction: 'adults' },
      ])
    ).toBe(false)
    expect(sellsAlcohol(undefined)).toBe(true)
  })

  it('el horario alcanza solo a las marcadas', () => {
    expect(isAlcoholic({ category_id: 'cervezas' }, CATEGORIES)).toBe(true)
    expect(isAlcoholic({ category_id: 'cigarrillos' }, CATEGORIES)).toBe(false)
    expect(isAlcoholic({ category_id: 'sin-definir' }, CATEGORIES)).toBe(false)
    expect(isAlcoholic({ category_id: 'cervezas' }, undefined)).toBe(false)
  })
})

describe('horario de venta de alcohol', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sin horario cargado no hay límite', () => {
    atArgentina('03:00')
    expect(getAlcoholHours(SIN_LIMITE, 'pickup')).toBeNull()
    expect(canReserveAlcohol(SIN_LIMITE, 'delivery')).toBe(true)
    expect(canPayAlcoholOnline(SIN_LIMITE, 'pickup')).toBe(true)
    expect(getAlcoholReopenTime(SIN_LIMITE, true)).toBeNull()
  })

  it('retiro y delivery tienen cada uno el suyo, y puede pasar la medianoche', () => {
    expect(getAlcoholHours(CONFIG, 'pickup')).toEqual({ open: '10:00', close: '21:00' })
    atArgentina('12:00')
    expect(canReserveAlcohol(CONFIG, 'pickup')).toBe(true)
    expect(canReserveAlcohol(CONFIG, 'delivery')).toBe(false)
    atArgentina('01:00')
    expect(canReserveAlcohol(CONFIG, 'pickup')).toBe(false)
    expect(canReserveAlcohol(CONFIG, 'delivery')).toBe(true)
  })

  it('online también tienen que entrar los 15 minutos para pagar', () => {
    atArgentina('20:44')
    expect(canPayAlcoholOnline(CONFIG, 'pickup')).toBe(true)
    atArgentina('20:45')
    expect(canPayAlcoholOnline(CONFIG, 'pickup')).toBe(false)
    expect(canReserveAlcohol(CONFIG, 'pickup')).toBe(true)
    // Cruza la medianoche
    atArgentina('23:50')
    expect(canPayAlcoholOnline(CONFIG, 'delivery')).toBe(true)
    atArgentina('09:50')
    expect(canPayAlcoholOnline(CONFIG, 'pickup')).toBe(false)
  })

  it('el catálogo lo frena solo si no se puede de ninguna forma', () => {
    atArgentina('01:00')
    expect(getAlcoholReopenTime(CONFIG, true)).toBeNull()
    expect(getAlcoholReopenTime(CONFIG, false)).toBe('10:00')
    atArgentina('05:00')
    expect(getAlcoholReopenTime(CONFIG, true)).toBe('10:00')
  })
})
