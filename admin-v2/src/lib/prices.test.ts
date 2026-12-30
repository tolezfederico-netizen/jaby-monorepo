import { describe, expect, it } from 'vitest'
import { formatPercentage, getAdjustedPrice, parsePercentage } from './prices'

describe('getAdjustedPrice', () => {
  it.each([
    [1000, 10, 1, 1100],
    [7000, 15, 100, 8100], // 8050: la mitad va para arriba
    [1250.5, 10, 1, 1376],
    [1999, 12.5, 50, 2250],
    [1000, -10, 10, 900],
  ])('$%d con %d%% a $%d queda en $%d', (price, percentage, rounding, expected) => {
    expect(getAdjustedPrice(price, percentage, rounding)).toBe(expected)
  })

  it('el redondeo nunca va en contra del cambio', () => {
    expect(getAdjustedPrice(520, 2, 100)).toBe(520)
    expect(getAdjustedPrice(580, -2, 100)).toBe(580)
  })
})

describe('parsePercentage', () => {
  it.each([
    ['10', 10],
    [' 12,5 ', 12.5],
    ['12.25', 12.25],
    ['0', null],
    ['', null],
    ['1,234', null],
    ['1.2.3', null],
  ])('"%s" es %s', (text, expected) => {
    expect(parsePercentage(text)).toBe(expected)
  })
})

it('formatPercentage muestra el signo', () => {
  expect(formatPercentage(10)).toBe('+10%')
  expect(formatPercentage(-5.5)).toBe('−5,5%')
})
