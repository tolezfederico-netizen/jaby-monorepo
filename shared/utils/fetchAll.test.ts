import { describe, expect, it } from 'vitest'
import { API_PAGE_SIZE, fetchAll } from './fetchAll'

function fakeTable(size: number) {
  const rows = Array.from({ length: size }, (_, i) => i)
  const ranges: [number, number][] = []
  const fetchPage = async (from: number, to: number) => {
    ranges.push([from, to])
    return { data: rows.slice(from, to + 1), error: null }
  }
  return { rows, ranges, fetchPage }
}

describe('fetchAll', () => {
  it('con menos de una tanda hace un solo pedido', async () => {
    const table = fakeTable(17)

    expect(await fetchAll(table.fetchPage)).toEqual(table.rows)
    expect(table.ranges).toEqual([[0, API_PAGE_SIZE - 1]])
  })

  it('junta todas las tandas sin repetir ni saltear filas', async () => {
    const table = fakeTable(2500)

    expect(await fetchAll(table.fetchPage)).toEqual(table.rows)
    expect(table.ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('con tandas justas pide una más para saber que terminó', async () => {
    const table = fakeTable(2000)

    expect(await fetchAll(table.fetchPage)).toHaveLength(2000)
    expect(table.ranges).toHaveLength(3)
  })

  it('si una tanda falla, no devuelve el catálogo a medias', async () => {
    const table = fakeTable(1500)
    const failing = async (from: number, to: number) =>
      from === 0 ? table.fetchPage(from, to) : { data: null, error: { message: 'sin conexión' } }

    await expect(fetchAll(failing)).rejects.toThrow('sin conexión')
  })
})
