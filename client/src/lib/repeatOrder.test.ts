import { describe, expect, it } from 'vitest'
import type { ProductType } from '@jaby/shared'
import { planRepeat } from './repeatOrder'

const product = (id: string, extra: Partial<ProductType> = {}) =>
  ({
    id,
    name: id,
    is_active: true,
    is_out_of_stock: false,
    stock: null,
    ...extra,
  }) as ProductType

const item = (id: string, quantity: number) => ({ product_id: id, name: id, quantity, price: 100 })
const now = () => null

describe('repetir la última reserva', () => {
  it('suma lo que hay y avisa lo que falta', () => {
    const products = [product('papas'), product('cola', { is_out_of_stock: true })]
    const plan = planRepeat([item('papas', 2), item('cola', 1), item('agua', 1)], products, [], now)

    expect(plan.items).toEqual([{ product: products[0], quantity: 2 }])
    expect(plan.missing).toEqual(['cola está agotado', 'agua ya no está disponible'])
  })

  it('con poco stock agrega lo que queda, contando lo que ya está en el carrito', () => {
    const papas = product('papas', { stock: 3 })
    const plan = planRepeat([item('papas', 4)], [papas], [{ product: papas, quantity: 1 }], now)

    expect(plan.items).toEqual([{ product: papas, quantity: 2 }])
    expect(plan.missing).toEqual(['De papas entraron 2 de 4: quedan 3 y ya tenías 1'])
  })

  it('sin el id del producto no adivina entre variantes con el mismo nombre', () => {
    const products = [product('1', { name: 'Papas' }), product('2', { name: 'Papas' })]
    const sinId = { name: 'Papas', quantity: 1, price: null }

    expect(planRepeat([sinId], products, [], now)).toEqual({
      items: [],
      missing: ['De Papas hay varias opciones: elegila en el catálogo'],
    })
    expect(planRepeat([sinId], products.slice(1), [], now).items).toEqual([
      { product: products[1], quantity: 1 },
    ])
    expect(planRepeat([{ ...sinId, product_id: '2' }], products, [], now).items).toEqual([
      { product: products[1], quantity: 1 },
    ])
  })

  it('deja afuera lo que todavía no se puede reservar', () => {
    const plan = planRepeat([item('cerveza', 1)], [product('cerveza')], [], () => '10:00')

    expect(plan.items).toEqual([])
    expect(plan.missing).toEqual(['cerveza se puede reservar desde las 10:00'])
  })
})
