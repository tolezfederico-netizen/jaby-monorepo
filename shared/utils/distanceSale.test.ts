import { describe, expect, it } from 'vitest'
import { getDistanceSale } from './distanceSale'

const sale = (delivery_enabled: boolean, mercadopago_enabled: boolean) =>
  getDistanceSale({ delivery_enabled, mercadopago_enabled })

describe('getDistanceSale', () => {
  it('solo reservas para retirar: no aplica', () => {
    expect(sale(false, false).applies).toBe(false)
    expect(getDistanceSale(undefined).applies).toBe(false)
  })

  it('arma el texto según lo que esté activo', () => {
    expect(sale(true, false)).toEqual({
      applies: true,
      scope: 'Si pediste delivery',
      receives: 'recibís',
    })
    expect(sale(false, true)).toEqual({
      applies: true,
      scope: 'Si pagaste online',
      receives: 'retirás',
    })
    expect(sale(true, true)).toEqual({
      applies: true,
      scope: 'Si pagaste online o pediste delivery',
      receives: 'retirás o recibís',
    })
  })
})
