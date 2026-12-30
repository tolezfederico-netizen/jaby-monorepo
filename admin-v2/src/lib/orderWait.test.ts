import { describe, expect, it } from 'vitest'
import { byLongestWait, getDelay, getStatusDate, isAbandoned, type WaitingOrder } from './orderWait'

const now = Date.parse('2026-12-30T15:00:00Z')
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
const order = (changes: Partial<WaitingOrder>): WaitingOrder => ({
  status: 'pending',
  modality: 'pickup',
  created_at: ago(600),
  ...changes,
})

describe('espera de una reserva', () => {
  it('una nueva se demora a los 15 minutos', () => {
    expect(getDelay(order({ created_at: ago(14) }), now)).toBeNull()
    expect(getDelay(order({ created_at: ago(15) }), now)).toBe('Sin contestar')
  })

  it('con pago online espera desde que se acreditó, no desde que se hizo', () => {
    const paid = order({ payment_method: 'mercadopago', created_at: ago(20), paid_at: ago(5) })
    expect(getStatusDate(paid)).toBe(ago(5))
    expect(getDelay(paid, now)).toBeNull()
  })

  it('un retiro listo se demora a las 2 horas y un delivery, a la hora y media', () => {
    const ready = { status: 'in_progress', in_progress_at: ago(100) } as const
    expect(getDelay(order(ready), now)).toBeNull()
    expect(getDelay(order({ ...ready, in_progress_at: ago(120) }), now)).toBe('Sin retirar')
    expect(getDelay(order({ ...ready, modality: 'delivery' }), now)).toBe('¿Se entregó?')
  })

  it('lo cerrado y lo que espera el pago no se demora', () => {
    for (const status of ['pending_payment', 'confirmed', 'completed', 'cancelled'] as const) {
      expect(getDelay(order({ status }), now)).toBeNull()
    }
  })

  it('va primero la que más espera y se separan las de más de un mes', () => {
    const [a, b] = [order({ created_at: ago(5) }), order({ created_at: ago(50) })]
    expect([a, b].sort(byLongestWait)).toEqual([b, a])
    expect(isAbandoned(order({ created_at: ago(29 * 1440) }), now)).toBe(false)
    expect(isAbandoned(order({ created_at: ago(30 * 1440) }), now)).toBe(true)
  })
})
