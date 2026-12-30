import { describe, expect, it } from 'vitest'
import { getLoadItems, getReasonLabel } from './stock'

describe('getLoadItems', () => {
  const quantities = {
    a: { text: '12', seen: 5 },
    b: { text: '0', seen: null },
    c: { text: '', seen: 3 },
  }

  it('un 0 cuenta solo en un conteo, y lo vacío nunca', () => {
    expect(getLoadItems(quantities, 'restock')).toEqual([{ id: 'a', quantity: 12, seen: 5 }])
    expect(getLoadItems(quantities, 'count')).toEqual([
      { id: 'a', quantity: 12, seen: 5 },
      { id: 'b', quantity: 0, seen: null },
    ])
  })
})

it('nombra todos los motivos de la base', () => {
  const labels = [
    'order',
    'cancellation',
    'reopening',
    'counter_sale',
    'restock',
    'count',
    'undo',
  ].map((reason) => getReasonLabel({ reason, stock: 1 }))
  expect(new Set(labels).size).toBe(7)
  expect(labels).not.toContain('Corrección')
  expect(getReasonLabel({ reason: 'adjustment', stock: 4 })).toBe('Corrección')
  expect(getReasonLabel({ reason: 'adjustment', stock: null })).toMatch(/dejó/)
})
