import { describe, expect, it } from 'vitest'
import { getNewProductIds } from './newProducts'

const NOW = Date.parse('2026-12-23T15:00:00Z')
const product = (id: string, created_at: string | null) => ({ id, created_at })

describe('getNewProductIds', () => {
  it('marca los cargados en los últimos 14 días', () => {
    const products = [
      product('hoy', '2026-12-23T10:00:00.123456+00:00'),
      product('justo', '2026-12-09T15:00:00+00:00'),
      product('pasado', '2026-12-09T14:59:59+00:00'),
      product('viejo', '2026-06-10T00:00:00+00:00'),
      product('sin fecha', null),
    ]
    expect([...getNewProductIds(products, NOW)]).toEqual(['hoy', 'justo'])
  })

  it('no marca ninguno si más de la mitad del catálogo es reciente', () => {
    const products = [
      product('a', '2026-12-20T00:00:00Z'),
      product('b', '2026-12-20T00:00:00Z'),
      product('c', '2026-06-10T00:00:00Z'),
    ]
    expect(getNewProductIds(products, NOW).size).toBe(0)
  })

  it('sin productos no falla', () => {
    expect(getNewProductIds([], NOW).size).toBe(0)
  })
})
