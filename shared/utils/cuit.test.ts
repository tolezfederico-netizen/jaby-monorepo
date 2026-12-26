import { describe, expect, it } from 'vitest'
import { formatCuit, normalizeCuit } from './cuit'

describe('normalizeCuit', () => {
  it('acepta con o sin guiones, puntos y espacios', () => {
    for (const value of ['20-12345678-6', '20123456786', ' 20.12345678.6 ']) {
      expect(normalizeCuit(value)).toBe('20123456786')
    }
  })

  it('rechaza el dígito verificador equivocado, el largo y las letras', () => {
    for (const value of ['20-12345678-5', '2012345678', '201234567866', 'CUIT 20123456786', '']) {
      expect(normalizeCuit(value)).toBeNull()
    }
    expect(normalizeCuit(null)).toBeNull()
  })
})

describe('formatCuit', () => {
  it('pone los guiones', () => {
    expect(formatCuit('20123456786')).toBe('20-12345678-6')
    expect(formatCuit('en trámite')).toBe('en trámite')
  })
})
