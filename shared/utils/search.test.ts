import { describe, expect, it } from 'vitest'
import { searchProducts } from './search'

const products = [
  { name: 'Gaseosa cola', description: '500 ml' },
  { name: 'Gaseosa cola', description: '1,5 L' },
  { name: 'Combo previa', description: 'Fernet y gaseosa cola' },
  { name: 'Alfajor', description: 'Sabor limón' },
  { name: 'Maní salado', description: null },
]

const names = (query: string) =>
  searchProducts(products, query).map((p) => `${p.name} ${p.description ?? ''}`.trim())

describe('searchProducts', () => {
  it('busca en la descripción', () => {
    expect(names('1,5')).toEqual(['Gaseosa cola 1,5 L'])
  })

  it('ignora acentos y mayúsculas', () => {
    expect(names('LIMON')).toEqual(['Alfajor Sabor limón'])
    expect(names('mani')).toEqual(['Maní salado'])
  })

  it('pide todas las palabras, repartidas entre nombre y descripción', () => {
    expect(names('cola 500')).toEqual(['Gaseosa cola 500 ml'])
    expect(names('cola limon')).toEqual([])
  })

  it('pone primero las coincidencias por nombre', () => {
    const sorted = searchProducts([...products].reverse(), 'gaseosa')
    expect(sorted.map((p) => p.name)).toEqual(['Gaseosa cola', 'Gaseosa cola', 'Combo previa'])
  })

  it('sin texto devuelve todo', () => {
    expect(searchProducts(products, '   ')).toEqual(products)
  })
})
