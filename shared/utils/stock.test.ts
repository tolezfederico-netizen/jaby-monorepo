import { describe, expect, it } from 'vitest'
import { MAX_ITEM_QUANTITY } from '../schemas/order'
import { getLastUnitsLabel, getMaxQuantity, isLowStock, isSoldOut } from './stock'

const product = (stock: number | null | undefined, is_out_of_stock = false) => ({
  stock,
  is_out_of_stock,
})

describe('stock', () => {
  it('sin control solo manda "Agotado"', () => {
    for (const stock of [null, undefined]) {
      expect(isSoldOut(product(stock))).toBe(false)
      expect(isSoldOut(product(stock, true))).toBe(true)
      expect(getMaxQuantity(product(stock))).toBe(MAX_ITEM_QUANTITY)
      expect(isLowStock(product(stock), 3)).toBe(false)
      expect(getLastUnitsLabel(product(stock), 3)).toBeNull()
    }
  })

  it('en 0 está agotado; "Agotado" a mano gana aunque queden unidades', () => {
    expect(isSoldOut(product(0))).toBe(true)
    expect(getMaxQuantity(product(0))).toBe(0)
    expect(getMaxQuantity(product(8, true))).toBe(0)
    expect(getLastUnitsLabel(product(2, true), 3)).toBeNull()
  })

  it('limita la cantidad a lo que queda, sin pasar del máximo por producto', () => {
    expect(getMaxQuantity(product(4))).toBe(4)
    expect(getMaxQuantity(product(500))).toBe(MAX_ITEM_QUANTITY)
  })

  it('avisa las últimas unidades desde el umbral', () => {
    expect(getLastUnitsLabel(product(4), 3)).toBeNull()
    expect(getLastUnitsLabel(product(3), 3)).toBe('Últimas 3 unidades')
    expect(getLastUnitsLabel(product(1), 3)).toBe('Última unidad')
    expect(getLastUnitsLabel(product(0), 3)).toBeNull()
    expect(isLowStock(product(0), 3)).toBe(true)
  })
})
