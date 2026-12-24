import { describe, expect, it } from 'vitest'
import { getOrderTodos } from './orderTodo'

const now = new Date('2026-12-24T20:00:00Z').getTime()
const hoursAgo = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString()

const base = {
  id: 'base',
  modality: 'pickup' as const,
  status: 'pending' as const,
  is_archived: false,
  created_at: hoursAgo(10),
  confirmed_at: null,
  in_progress_at: null,
}
const ready = { ...base, status: 'in_progress' as const, confirmed_at: hoursAgo(9) }

describe('"Para hacer" del inicio', () => {
  it('ordena por tipo y, dentro de cada uno, lo más demorado primero', () => {
    const todos = getOrderTodos(
      [
        { ...ready, id: 'lista', in_progress_at: hoursAgo(5) },
        { ...base, id: 'confirmada', status: 'confirmed' as const, confirmed_at: hoursAgo(8) },
        { ...base, id: 'nueva', created_at: hoursAgo(1) },
        { ...base, id: 'vieja', created_at: hoursAgo(3) },
      ],
      now
    )
    expect(todos.map((todo) => [todo.order.id, todo.label])).toEqual([
      ['vieja', 'Sin confirmar'],
      ['nueva', 'Sin confirmar'],
      ['confirmada', 'Por preparar'],
      ['lista', 'Sin retirar'],
    ])
  })

  it('lo que espera hace más de 30 días va al final', () => {
    const todos = getOrderTodos(
      [
        { ...base, id: 'abandonada', created_at: hoursAgo(31 * 24) },
        { ...ready, id: 'lista', in_progress_at: hoursAgo(5) },
        { ...base, id: 'nueva', created_at: hoursAgo(1) },
      ],
      now
    )
    expect(todos.map((todo) => todo.order.id)).toEqual(['nueva', 'lista', 'abandonada'])
  })

  it('un retiro listo aparece a las 2 horas, contadas desde que se marcó', () => {
    expect(getOrderTodos([{ ...ready, in_progress_at: hoursAgo(1.9) }], now)).toHaveLength(0)
    const [todo] = getOrderTodos([{ ...ready, in_progress_at: hoursAgo(2) }], now)
    expect(todo.since).toBe(hoursAgo(2))
  })

  it('sin la fecha en que se marcó lista, cuenta desde la confirmación', () => {
    expect(getOrderTodos([ready], now)[0].since).toBe(hoursAgo(9))
  })

  it('un delivery en camino no aparece', () => {
    const onTheWay = { ...ready, modality: 'delivery' as const, in_progress_at: hoursAgo(5) }
    expect(getOrderTodos([onTheWay], now)).toHaveLength(0)
  })

  it('lo terminado, cancelado o archivado no aparece', () => {
    const closed = [
      { ...base, status: 'completed' as const },
      { ...base, status: 'cancelled' as const },
      { ...base, is_archived: true },
    ]
    expect(getOrderTodos(closed, now)).toHaveLength(0)
  })
})
