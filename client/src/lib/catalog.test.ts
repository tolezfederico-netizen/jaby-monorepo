import { describe, expect, it } from 'vitest'
import type { ProductType } from '@jaby/shared'
import { getBrands, getRelated, getVariants, sortProducts } from './catalog'

const product = (id: string, extra: Partial<ProductType> = {}) =>
  ({
    id,
    name: id,
    price: 100,
    category_id: 'snacks',
    brand: null,
    is_active: true,
    is_out_of_stock: false,
    stock: null,
    created_at: '2026-01-01T00:00:00Z',
    ...extra,
  }) as ProductType

const ids = (products: ProductType[]) => products.map(({ id }) => id)

describe('sortProducts', () => {
  const list = [
    product('a', { price: 300 }),
    product('b', { price: null }),
    product('c', { price: 100, created_at: '2026-05-01T00:00:00Z' }),
  ]

  it('ordena por precio y deja al final los que no tienen', () => {
    expect(ids(sortProducts(list, 'precio'))).toEqual(['c', 'a', 'b'])
    expect(ids(sortProducts(list, 'precio-desc'))).toEqual(['a', 'c', 'b'])
  })

  it('pone primero lo último cargado', () => {
    expect(ids(sortProducts(list, 'novedades'))[0]).toBe('c')
  })

  it('sin orden no toca nada', () => {
    expect(sortProducts(list, null)).toBe(list)
  })
})

describe('getBrands', () => {
  it('no repite ni cuenta los vacíos', () => {
    const list = [product('a', { brand: 'Lays' }), product('b'), product('c', { brand: 'Lays' })]
    expect(getBrands(list)).toEqual(['Lays'])
  })
})

describe('getVariants', () => {
  const queso = product('queso', { name: 'Doritos' })

  it('junta los del mismo nombre, también los agotados', () => {
    const list = [
      queso,
      product('chili', { name: ' doritos ', is_active: false, is_out_of_stock: true }),
      product('pausado', { name: 'Doritos', is_active: false }),
      product('otro'),
    ]
    expect(ids(getVariants(queso, list))).toEqual(['queso', 'chili'])
  })

  it('sin otros, ninguna', () => {
    expect(getVariants(queso, [queso, product('otro')])).toEqual([])
  })
})

describe('getRelated', () => {
  it('de la categoría, con stock, sin variantes y primero de la marca', () => {
    const base = product('base', { brand: 'Lays' })
    const list = [
      base,
      product('variante', { name: 'base' }),
      product('suelto'),
      product('agotado', { is_out_of_stock: true }),
      product('bebida', { category_id: 'bebidas' }),
      product('marca', { brand: 'Lays' }),
    ]
    expect(ids(getRelated(base, list))).toEqual(['marca', 'suelto'])
  })
})
