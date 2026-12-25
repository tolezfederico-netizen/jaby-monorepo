import { describe, expect, it } from 'vitest'
import { OrderStatusSchema } from '@jaby/shared'
import type { OrderTrackingType } from '@jaby/shared'
import { getTrackingHeadline, getTrackingPath, getTrackingSteps, isUuid } from './orderTracking'

const reserva: OrderTrackingType = {
  order_number: 86,
  status: 'pending',
  modality: 'pickup',
  total: 1000,
  delivery_cost: 0,
  created_at: '2026-12-24T10:00:00Z',
  confirmed_at: null,
  in_progress_at: null,
  completed_at: null,
  cancelled_at: null,
  payment_method: 'on_site',
  payment_status: 'not_applicable',
  payment_expires_at: null,
  items: [],
}

const pasos = (cambios: Partial<OrderTrackingType> = {}) =>
  getTrackingSteps({ ...reserva, ...cambios }).map((p) => `${p.isDone ? '✓' : '·'} ${p.label}`)

describe('pasos del seguimiento', () => {
  it('se llaman según la modalidad y se marcan hasta el estado actual', () => {
    expect(pasos()).toEqual(['✓ Recibida', '· Confirmada', '· Lista para retirar', '· Retirada'])
    expect(pasos({ status: 'in_progress', modality: 'delivery' })).toEqual([
      '✓ Recibida',
      '✓ Confirmada',
      '✓ En camino',
      '· Entregada',
    ])
  })

  it('una cancelada muestra hasta dónde llegó y no los pasos que faltaban', () => {
    expect(
      pasos({
        status: 'cancelled',
        confirmed_at: '2026-12-24T10:05:00Z',
        cancelled_at: '2026-12-24T10:10:00Z',
      })
    ).toEqual(['✓ Recibida', '✓ Confirmada', '✓ Cancelada'])
  })

  it('todos los estados tienen título', () => {
    for (const status of OrderStatusSchema.options) {
      expect(getTrackingHeadline(status, 'pickup').title).toBeTruthy()
      expect(getTrackingHeadline(status, 'delivery').title).toBeTruthy()
    }
  })
})

describe('enlace', () => {
  it('lleva la reserva y su código', () => {
    expect(getTrackingPath('id', 'codigo')).toBe('/pedido/id?t=codigo')
  })

  it('reconoce un id con forma válida', () => {
    expect(isUuid('00000000-0000-0000-0000-0000000000b1')).toBe(true)
    expect(isUuid('undefined')).toBe(false)
    expect(isUuid(null)).toBe(false)
  })
})
