import { describe, expect, it } from 'vitest'
import type { ProductType } from '@jaby/shared'
import { EMPTY_PRODUCT, parsePrice, reviewProduct, toCopy, toProductForm } from './productForm'

const PRODUCT: ProductType = {
  id: 'p1',
  name: 'Yerba',
  description: '1 kg',
  price: 1500.5,
  category_id: 'c1',
  brand: 'Playadito',
  image_url: 'https://example.com/a.jpg',
  is_active: true,
  is_featured: true,
  is_out_of_stock: true,
  stock: 5,
}

describe('parsePrice', () => {
  it.each([
    ['1500', 1500],
    ['1.500', 1500],
    ['1.500,50', 1500.5],
    ['$ 900', 900],
    ['', null],
    ['  ', null],
    ['0', undefined],
    ['1,500', undefined],
    ['mil', undefined],
    ['-5', undefined],
    ['999999999', undefined],
  ])('%j es %j', (text, price) => {
    expect(parsePrice(text)).toBe(price)
  })
})

describe('reviewProduct', () => {
  const form = toProductForm(PRODUCT)
  const review = (changes: Partial<typeof form>) => reviewProduct({ ...form, ...changes }, form)

  it('al editar manda solo lo que cambió', () => {
    expect(review({})).toEqual({ changes: {}, stock: undefined })
    expect(review({ price: '1.600', description: ' ' })).toEqual({
      changes: { price: 1600, description: null },
      stock: undefined,
    })
  })

  it('distingue no tocar el stock de dejar de contarlo', () => {
    expect(review({ stock: '' })).toMatchObject({ stock: null })
    expect(review({ stock: '0' })).toMatchObject({ stock: 0 })
  })

  it('al crear manda todo', () => {
    const created = reviewProduct(
      { ...EMPTY_PRODUCT, name: ' Yerba ', price: '900', category_id: 'c1', stock: '12' },
      null
    )
    expect(created).toEqual({
      changes: {
        name: 'Yerba',
        description: null,
        price: 900,
        category_id: 'c1',
        brand: null,
        image_url: null,
        is_active: true,
        is_featured: false,
        is_out_of_stock: false,
      },
      stock: 12,
    })
  })

  it('sin precio se guarda solo pausado', () => {
    expect(review({ price: '' })).toMatchObject({ failure: { field: 'price' } })
    expect(review({ price: '', is_active: false })).toMatchObject({
      changes: { price: null, is_active: false },
    })
  })

  it.each([
    [{ name: ' ' }, 'name'],
    [{ category_id: '' }, 'category_id'],
    [{ price: 'mil', is_active: false }, 'price'],
  ])('%j no se guarda', (changes, field) => {
    expect(review(changes)).toMatchObject({ failure: { field } })
  })
})

it('una copia no lleva stock, destacado ni marca de agotado', () => {
  expect(toCopy(PRODUCT)).toMatchObject({
    name: 'Yerba',
    price: '1500,5',
    is_featured: false,
    is_out_of_stock: false,
    stock: null,
  })
})
