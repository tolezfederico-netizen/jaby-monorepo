import { describe, expect, it } from 'vitest'
import { formatPhone, normalizePhone } from './phone'

describe('normalizePhone', () => {
  it.each([
    ['11 2345-6789', '5491123456789'],
    ['011 15 2345-6789', '5491123456789'],
    ['+54 9 11 2345-6789', '5491123456789'],
    ['+54 11 2345-6789', '5491123456789'],
    ['0054 9 11 2345-6789', '5491123456789'],
    ['+54 9 11 15 2345-6789', '5491123456789'],
    ['5491123456789', '5491123456789'],
    // Código de área de 3 dígitos
    ['0351 15 234-5678', '5493512345678'],
    // Código de área de 4 dígitos que empieza igual que uno de 3 (348)
    ['03489 15 43-1234', '5493489431234'],
    // El número puede empezar con 15 sin que sea el prefijo
    ['11 1523-4567', '5491115234567'],
  ])('%s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected)
  })

  it.each([
    ['vacío', ''],
    ['nulo', null],
    ['sin código de área', '2345-6789'],
    ['15 sin código de área', '15 2345-6789'],
    ['un dígito de más', '11 2345-67890'],
    ['un dígito de menos', '11 2345-678'],
    ['código de área inexistente', '99 2345-6789'],
    ['texto', 'sin teléfono'],
  ])('rechaza: %s', (_caso, raw) => {
    expect(normalizePhone(raw)).toBeNull()
  })
})

describe('formatPhone', () => {
  it('muestra el número legible', () => {
    expect(formatPhone('5491123456789')).toBe('+54 9 11 2345-6789')
    expect(formatPhone('5493489431234')).toBe('+54 9 348943-1234')
  })

  it('deja como está lo que no tiene el formato', () => {
    expect(formatPhone('1123')).toBe('1123')
    expect(formatPhone(null)).toBe('')
  })
})
