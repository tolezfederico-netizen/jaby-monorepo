import { describe, expect, it } from 'vitest'
import { needsDocument } from './orderAge'

const categories = [
  { id: 'golosinas', age_restriction: 'none' as const },
  { id: 'cigarrillos', age_restriction: 'adults' as const },
  { id: 'nueva', age_restriction: null },
]
const products = categories.map(({ id }) => ({ id: `p-${id}`, category_id: id }))
const check = (...ids: (string | null)[]) =>
  needsDocument({ order_items: ids.map((product_id) => ({ product_id })) }, products, categories)

describe('pedir documento', () => {
  it('alcanza con un producto para mayores', () => {
    expect(check('p-golosinas')).toBe(false)
    expect(check('p-golosinas', 'p-cigarrillos')).toBe(true)
  })

  it('una categoría sin definir lo pide por las dudas; un producto borrado no se sabe', () => {
    expect(check('p-nueva')).toBe(true)
    expect(check('borrado', null)).toBe(false)
  })
})
