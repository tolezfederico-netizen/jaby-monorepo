import { describe, expect, it } from 'vitest'
import { OrderModalitySchema, OrderStatusSchema, PaymentStatusSchema } from '@jaby/shared'
import type { OrderTrackingType } from '@jaby/shared'
import {
  getPaymentLabel,
  getTrackingHeadline,
  getTrackingPath,
  getTrackingSteps,
  isUuid,
} from './orderTracking'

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

  it('con pago online suma el pago, y una cancelada solo lo muestra si se pagó', () => {
    const online = { payment_method: 'mercadopago', payment_status: 'pending' } as const
    expect(pasos({ ...online, status: 'pending_payment' })).toEqual([
      '✓ Recibida',
      '· Pagada',
      '· Confirmada',
      '· Lista para retirar',
      '· Retirada',
    ])
    expect(pasos({ ...online, payment_status: 'approved' }).slice(0, 3)).toEqual([
      '✓ Recibida',
      '✓ Pagada',
      '· Confirmada',
    ])
    expect(pasos({ ...online, status: 'cancelled' })).toEqual(['✓ Recibida', '✓ Cancelada'])
    expect(pasos({ ...online, status: 'cancelled', payment_status: 'refunded' })).toEqual([
      '✓ Recibida',
      '✓ Pagada',
      '✓ Cancelada',
    ])
  })
})

describe('título', () => {
  const AHORA = Date.parse('2026-12-24T10:00:00Z')
  const online: OrderTrackingType = {
    ...reserva,
    status: 'pending_payment',
    payment_method: 'mercadopago',
    payment_status: 'pending',
    payment_expires_at: '2026-12-24T10:15:00Z',
  }

  it('hay uno para cada estado, modalidad y pago', () => {
    for (const status of OrderStatusSchema.options) {
      for (const modality of OrderModalitySchema.options) {
        for (const payment_status of PaymentStatusSchema.options) {
          const order = { ...reserva, status, modality, payment_status }
          expect(getTrackingHeadline(order, AHORA).title).toBeTruthy()
        }
      }
    }
  })

  it('mientras espera el pago dice hasta cuándo, y después que se terminó el tiempo', () => {
    expect(getTrackingHeadline(online, AHORA).text).toMatch(/hasta las \d{2}:15 para pagarla/)
    const rechazada = { ...online, payment_status: 'rejected' as const }
    expect(getTrackingHeadline(rechazada, AHORA).title).toBe('El pago no se aprobó')
    const vencida = getTrackingHeadline(rechazada, AHORA + 14 * 60_000)
    expect(vencida.title).toBe('Se terminó el tiempo para pagar')
  })

  it('al volver con el pago aprobado no pide pagar de nuevo, pero manda la base', () => {
    expect(getTrackingHeadline(online, AHORA, true).title).toBe('Estamos confirmando tu pago')
    expect(getPaymentLabel(online, true)).toBe('Confirmando')
    const cancelada = { ...online, status: 'cancelled' as const }
    expect(getPaymentLabel(cancelada, true)).toBe('Online, sin pagar')
    expect(getTrackingHeadline(cancelada, AHORA, true).title).toBe('Reserva cancelada')
  })

  it('ya paga, nunca pide el WhatsApp ni el pago', () => {
    for (const status of ['pending', 'confirmed', 'in_progress', 'completed'] as const) {
      for (const modality of OrderModalitySchema.options) {
        const paga = { ...online, status, modality, payment_status: 'approved' as const }
        expect(getTrackingHeadline(paga, AHORA).text).not.toMatch(/Pagás|mandarle/)
      }
    }
  })

  it('sin pago online queda igual que antes', () => {
    expect(getTrackingHeadline(reserva, AHORA).text).toContain('Si no llegaste a mandarle')
    expect(getTrackingHeadline({ ...reserva, status: 'in_progress' }, AHORA).text).toBe(
      'Ya podés pasar a buscarla. Pagás al retirarla.'
    )
    expect(getTrackingHeadline({ ...reserva, status: 'cancelled' }, AHORA).text).toBe(
      'Si tenés alguna duda, escribile al local.'
    )
    expect(getPaymentLabel(reserva)).toBeNull()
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
