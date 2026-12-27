import { OrderCreateSchema, type OrderCreateType } from '@jaby/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAttempt } from './attemptKey'

const ITEM = {
  product_id: '00000000-0000-4000-8000-000000000001',
  product_name: 'Papas',
  quantity: 2,
  unit_price: 500,
  subtotal: 1000,
}

const ORDER: OrderCreateType = {
  modality: 'delivery',
  customer_name: 'Cliente',
  customer_phone: '5491123456789',
  customer_address: 'Calle 1',
  items: [ITEM],
  total: 1000,
  delivery_cost: 700,
}

afterEach(() => vi.unstubAllGlobals())

describe('getAttempt', () => {
  it('repite la clave si se confirma lo mismo', () => {
    const first = getAttempt(null, ORDER)
    expect(getAttempt(first, { ...ORDER })).toBe(first)
  })

  it('repite la clave aunque cambien los precios o el consentimiento', () => {
    const first = getAttempt(null, ORDER)
    const updated = {
      ...ORDER,
      items: [{ ...ITEM, product_name: 'Papas fritas', unit_price: 600, subtotal: 1200 }],
      total: 1200,
      delivery_cost: 800,
      marketing_consent: true,
    }
    expect(getAttempt(first, updated).key).toBe(first.key)
  })

  it.each<[string, Partial<OrderCreateType>]>([
    ['la modalidad', { modality: 'pickup' }],
    ['la forma de pago', { payment_method: 'mercadopago' }],
    ['el nombre', { customer_name: 'Otro' }],
    ['el teléfono', { customer_phone: '5491199999999' }],
    ['la dirección', { customer_address: 'Calle 2' }],
    ['las notas', { notes: 'Sin sal' }],
    ['la cantidad', { items: [{ ...ITEM, quantity: 3 }] }],
    [
      'los productos',
      { items: [ITEM, { ...ITEM, product_id: ITEM.product_id.replace('1', '2') }] },
    ],
  ])('usa otra clave si cambia %s', (_, change) => {
    const first = getAttempt(null, ORDER)
    expect(getAttempt(first, { ...ORDER, ...change }).key).not.toBe(first.key)
  })

  it('sin crypto.randomUUID arma igual una clave válida', () => {
    const { crypto } = globalThis
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(bytes),
    })
    const { key } = getAttempt(null, ORDER)
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(OrderCreateSchema.parse({ ...ORDER, attempt_key: key }).attempt_key).toBe(key)
  })
})
