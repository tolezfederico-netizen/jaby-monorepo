import { describe, expect, it } from 'vitest'
import type { ProductType } from '@jaby/shared'
import { moveItem } from './categories'
import { getProductFilter, matchesFilter, sortProducts } from './productList'

const product = (changes: Partial<ProductType>): ProductType => ({
  id: 'p',
  name: 'P',
  price: 100,
  category_id: 'c',
  image_url: 'x',
  is_active: true,
  is_featured: false,
  is_out_of_stock: false,
  stock: null,
  ...changes,
})

describe('matchesFilter', () => {
  it('un eliminado aparece solo en Eliminados', () => {
    const deleted = product({ deleted_at: '2026-12-30', is_active: false, image_url: null })
    for (const filter of ['all', 'paused', 'no_image', 'out_of_stock'] as const) {
      expect(matchesFilter(deleted, filter, 3)).toBe(false)
    }
    expect(matchesFilter(deleted, 'deleted', 3)).toBe(true)
  })

  it('"Queda poco" son los publicados sin marcar, también en 0', () => {
    const isLow = (changes: Partial<ProductType>) => matchesFilter(product(changes), 'low_stock', 3)
    expect(isLow({ stock: 3 })).toBe(true)
    expect(isLow({ stock: 0 })).toBe(true)
    expect(isLow({ stock: 4 })).toBe(false)
    expect(isLow({ stock: null })).toBe(false)
    expect(isLow({ stock: 1, is_active: false })).toBe(false)
    expect(isLow({ stock: 1, is_out_of_stock: true })).toBe(false)
  })
})

it('las direcciones de antes siguen andando', () => {
  expect(getProductFilter('low_stock')).toBe('low_stock')
  expect(getProductFilter('out_of_stock')).toBe('out_of_stock')
  expect(getProductFilter('cualquiera')).toBe('all')
})

it('por precio, primero los que no tienen', () => {
  const list = [product({ id: 'a', price: 5 }), product({ id: 'b', price: null })]
  expect(sortProducts(list, 'price').map(({ id }) => id)).toEqual(['b', 'a'])
  expect(sortProducts(list, null)).toBe(list)
})

it('mover más allá de una punta no cambia nada', () => {
  expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
  expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
})
