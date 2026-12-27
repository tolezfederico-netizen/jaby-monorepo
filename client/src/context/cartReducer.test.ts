import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_ITEM_QUANTITY, type ProductType } from '@jaby/shared'
import { cartReducer, getInitialCartState } from './cartReducer'

// El reducer solo mira id, nombre y la identidad del objeto.
const product = (id: string, price = 100) =>
  ({ id, name: `Producto ${id}`, price }) as unknown as ProductType

const a = product('a')
const b = product('b')
const empty = { items: [] }

describe('cartReducer', () => {
  it('agrega un producto y suma cantidad si ya estaba', () => {
    const once = cartReducer(empty, { type: 'ADD_ITEM', product: a })
    const twice = cartReducer(once, { type: 'ADD_ITEM', product: a })
    expect(twice.items).toEqual([{ product: a, quantity: 2 }])
  })

  it('no pasa del máximo por producto', () => {
    const full = { items: [{ product: a, quantity: MAX_ITEM_QUANTITY }] }
    expect(cartReducer(full, { type: 'ADD_ITEM', product: a })).toBe(full)
    const updated = cartReducer(full, {
      type: 'UPDATE_QUANTITY',
      productId: 'a',
      quantity: MAX_ITEM_QUANTITY + 5,
    })
    expect(updated.items[0].quantity).toBe(MAX_ITEM_QUANTITY)
  })

  it('no pasa del stock que queda', () => {
    const last = { ...a, stock: 2 }
    const full = { items: [{ product: last, quantity: 2 }] }
    expect(cartReducer(full, { type: 'ADD_ITEM', product: last })).toBe(full)
    expect(cartReducer(empty, { type: 'ADD_ITEM', product: { ...a, stock: 0 } })).toBe(empty)

    const over = { items: [{ product: last, quantity: 5 }] }
    const lower = cartReducer(over, { type: 'UPDATE_QUANTITY', productId: 'a', quantity: 4 })
    expect(lower.items[0].quantity).toBe(2)
  })

  it('al ajustar un producto agotado lo saca, pero al sincronizar conserva la cantidad', () => {
    const state = { items: [{ product: a, quantity: 2 }] }
    const soldOut = { ...a, stock: 0 }
    const synced = cartReducer(state, { type: 'SYNC_PRODUCTS', products: [soldOut] })
    expect(synced.items).toEqual([{ product: soldOut, quantity: 2 }])
    expect(
      cartReducer(synced, { type: 'UPDATE_QUANTITY', productId: 'a', quantity: 1 }).items
    ).toEqual([])
  })

  it('quita el producto al bajar a cero o al eliminarlo', () => {
    const state = {
      items: [
        { product: a, quantity: 1 },
        { product: b, quantity: 2 },
      ],
    }
    const zero = cartReducer(state, { type: 'UPDATE_QUANTITY', productId: 'a', quantity: 0 })
    const removed = cartReducer(state, { type: 'REMOVE_ITEM', productId: 'a' })
    expect(zero.items).toEqual([{ product: b, quantity: 2 }])
    expect(removed.items).toEqual([{ product: b, quantity: 2 }])
  })

  it('se vacía', () => {
    const state = { items: [{ product: a, quantity: 1 }] }
    expect(cartReducer(state, { type: 'CLEAR_CART' }).items).toEqual([])
  })

  it('actualiza precios viejos con el catálogo y conserva lo que ya no está', () => {
    const state = {
      items: [
        { product: a, quantity: 2 },
        { product: b, quantity: 1 },
      ],
    }
    const newA = product('a', 150)
    const synced = cartReducer(state, { type: 'SYNC_PRODUCTS', products: [newA] })
    expect(synced.items).toEqual([
      { product: newA, quantity: 2 },
      { product: b, quantity: 1 },
    ])
    expect(cartReducer(synced, { type: 'SYNC_PRODUCTS', products: [newA] })).toBe(synced)
  })
})

describe('getInitialCartState', () => {
  const stub = (stored: string | null) =>
    vi.stubGlobal('window', { localStorage: { getItem: () => stored } })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('recupera un carrito guardado', () => {
    const saved = { items: [{ product: a, quantity: 3 }] }
    stub(JSON.stringify(saved))
    expect(getInitialCartState()).toEqual(saved)
  })

  it.each([null, 'no es json', '{"items":1}', '{"items":[{"quantity":1}]}'])(
    'arranca vacío con %s',
    (stored) => {
      stub(stored)
      expect(getInitialCartState()).toEqual(empty)
    }
  )

  it('arranca vacío si localStorage falla', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('bloqueado')
        },
      },
    })
    expect(getInitialCartState()).toEqual(empty)
  })
})
