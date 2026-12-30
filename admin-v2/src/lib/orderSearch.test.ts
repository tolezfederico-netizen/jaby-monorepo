import { describe, expect, it } from 'vitest'
import { getOrderSearchFilter } from './orderSearch'

/** El patrón del nombre, como lo compara la base (~*). */
const matches = (search: string, name: string) => {
  const pattern = /^customer_name\.imatch\."(.*)"$/.exec(getOrderSearchFilter(search) ?? '')
  return new RegExp(pattern![1], 'i').test(name)
}

describe('buscar reservas', () => {
  it('por nombre, sin importar acentos ni mayúsculas', () => {
    expect(matches('jose', 'José Núñez')).toBe(true)
    expect(matches('NUÑEZ', 'José Núñez')).toBe(true)
    expect(matches('nunez', 'José Núñez')).toBe(true)
    expect(matches('ana', 'Pedro Gómez')).toBe(false)
  })

  it('lo escrito no puede cambiar el filtro ni el patrón', () => {
    expect(getOrderSearchFilter('ab",id.eq.1')).toBe(
      'customer_name.imatch."[aáÁ]b..[iíÍ]d.[eéÉ]q.1"'
    )
    expect(getOrderSearchFilter('a(b\\')).toBe('customer_name.imatch."[aáÁ].b."')
  })

  it('por número o teléfono', () => {
    expect(getOrderSearchFilter('#0118')).toBe('order_number.eq.118,customer_phone.like."%0118%"')
    expect(getOrderSearchFilter('7')).toBe('order_number.eq.7')
    expect(getOrderSearchFilter('011 15 5555-0100')).toBe('customer_phone.like."%5491155550100%"')
  })

  it('muy poco no busca', () => {
    expect(getOrderSearchFilter('  ')).toBeNull()
    expect(getOrderSearchFilter('a')).toBeNull()
    expect(getOrderSearchFilter('-')).toBeNull()
  })
})
