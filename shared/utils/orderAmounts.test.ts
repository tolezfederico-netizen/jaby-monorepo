import { describe, expect, it } from 'vitest'
import { getOrderAmounts } from './orderAmounts'

describe('getOrderAmounts', () => {
  it('no vuelve a sumar el envío, que ya está en el total', () => {
    expect(getOrderAmounts({ total: 11500, delivery_cost: 1500 })).toEqual({
      subtotal: 10000,
      deliveryCost: 1500,
      total: 11500,
    })
  })

  it('sin envío, el subtotal es el total', () => {
    const amounts = { subtotal: 10000, deliveryCost: 0, total: 10000 }
    expect(getOrderAmounts({ total: 10000, delivery_cost: null })).toEqual(amounts)
    expect(getOrderAmounts({ total: 10000 })).toEqual(amounts)
  })
})
