import { describe, expect, it } from 'vitest'
import { getCustomerSearchFilter, getCustomerSummary } from './customers'

describe('buscar clientes', () => {
  it('por nombre, sin importar los acentos', () => {
    expect(getCustomerSearchFilter(' jose ')).toBe('name.imatch."j[oóÓ]s[eéÉ]"')
  })

  it('por teléfono, entero o una parte', () => {
    expect(getCustomerSearchFilter('011 15 5555-0100')).toBe('phone.like."%5491155550100%"')
    expect(getCustomerSearchFilter('5555')).toBe('phone.like."%5555%"')
    expect(getCustomerSearchFilter('011')).toBe('phone.like."%11%"')
  })

  it('sin nada para buscar, todos', () => {
    expect(getCustomerSearchFilter('  ')).toBeNull()
    expect(getCustomerSearchFilter('-')).toBeNull()
  })

  it('lo escrito no puede cambiar el filtro', () => {
    expect(getCustomerSearchFilter('ab",id.eq.1')).toBe('name.imatch."[aáÁ]b..[iíÍ]d.[eéÉ]q.1"')
  })
})

describe('resumen de un cliente', () => {
  it('suma lo completado, sin envíos, canceladas ni pagos devueltos', () => {
    const summary = getCustomerSummary([
      { status: 'completed', total: 5000, delivery_cost: 800 },
      { status: 'completed', total: 3000 },
      { status: 'completed', total: 9000, payment_status: 'refunded' },
      { status: 'cancelled', total: 7000 },
      { status: 'confirmed', total: 2000 },
      { status: 'pending_payment', total: 1000 },
    ])
    expect(summary).toMatchObject({ completed: 2, sold: 7200, cancelled: 1 })
    expect(summary.open.map(({ total }) => total)).toEqual([2000, 1000])
  })
})
