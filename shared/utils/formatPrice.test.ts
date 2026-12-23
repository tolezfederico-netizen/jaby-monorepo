import { describe, expect, it } from 'vitest'
import { formatPrice } from './formatPrice'

// Intl separa el símbolo con un espacio duro.
const format = (amount: number) => formatPrice(amount).replace(/\s/g, ' ')

describe('formatPrice', () => {
  it('formatea en pesos con separador de miles', () => {
    expect(format(1500)).toBe('$ 1.500')
    expect(format(1234567)).toBe('$ 1.234.567')
    expect(format(0)).toBe('$ 0')
  })

  it('no muestra centavos', () => {
    expect(format(99.4)).toBe('$ 99')
    expect(format(99.6)).toBe('$ 100')
  })
})
