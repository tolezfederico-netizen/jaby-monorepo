import { describe, expect, it } from 'vitest'
import { toWhatsAppNumber } from './whatsapp'

describe('toWhatsAppNumber', () => {
  it('lleva el número a 549 + área + número', () => {
    expect(toWhatsAppNumber('11 2345-6789')).toBe('5491123456789')
    expect(toWhatsAppNumber('541123456789')).toBe('5491123456789')
  })

  it('si no puede, deja los dígitos con el 54', () => {
    expect(toWhatsAppNumber('2345-6789')).toBe('5423456789')
  })

  it('no repite el 54', () => {
    expect(toWhatsAppNumber('+54 9 11 2345-6789')).toBe('5491123456789')
    expect(toWhatsAppNumber('5491123456789')).toBe('5491123456789')
  })

  it('devuelve vacío si no hay número', () => {
    expect(toWhatsAppNumber('')).toBe('')
    expect(toWhatsAppNumber(null)).toBe('')
    expect(toWhatsAppNumber(undefined)).toBe('')
    expect(toWhatsAppNumber('sin teléfono')).toBe('')
  })
})
