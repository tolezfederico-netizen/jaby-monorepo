import { describe, expect, it } from 'vitest'
import { getCancelPaymentWarning, getPaymentBadge, getRefundedWarning } from './orderPayment'
import { getOrderMessage } from './orderMessages'

const online = {
  status: 'pending' as const,
  payment_method: 'mercadopago' as const,
  payment_status: 'approved' as const,
  total: 7500,
  paid_amount: 7500,
}

describe('etiqueta de pago', () => {
  it('no sale en lo que se paga en mano ni mientras se espera el pago', () => {
    expect(getPaymentBadge({ ...online, payment_method: 'on_site' })).toBeNull()
    expect(
      getPaymentBadge({ ...online, status: 'pending_payment', payment_status: 'pending' })
    ).toBeNull()
  })

  it('distingue lo pagado, lo que hay que revisar y lo que no se pagó', () => {
    expect(getPaymentBadge(online)?.label).toBe('Pagada online')
    expect(getPaymentBadge({ ...online, payment_status: 'in_review' })?.tone).toBe('warning')
    expect(
      getPaymentBadge({ ...online, status: 'cancelled', payment_status: 'pending' })?.label
    ).toBe('Sin pagar')
  })
})

describe('aviso al cancelar', () => {
  it('pide reembolsar si entró plata', () => {
    expect(getCancelPaymentWarning(online, false)).toContain('reembolso desde Mercado Pago')
    expect(getCancelPaymentWarning({ ...online, payment_status: 'rejected' }, true)).not.toBe('')
  })

  it('no dice nada sin un pago', () => {
    expect(getCancelPaymentWarning({ ...online, payment_status: 'rejected' }, false)).toBe('')
    expect(getCancelPaymentWarning({ ...online, payment_method: 'on_site' }, false)).toBe('')
  })

  it('al confirmar, avisa solo si el pago se devolvió', () => {
    expect(getRefundedWarning({ ...online, payment_status: 'refunded' })).toContain('no está paga')
    expect(getRefundedWarning(online)).toBe('')
    expect(getRefundedWarning({ ...online, payment_method: 'on_site' })).toBe('')
  })
})

describe('WhatsApp de una reserva con pago online', () => {
  const order = { customer_name: 'Ana', order_number: 91, modality: 'pickup' as const }

  it('no le pide que pague a quien ya pagó', () => {
    for (const status of ['confirmed', 'in_progress'] as const) {
      for (const modality of ['pickup', 'delivery'] as const) {
        const text = getOrderMessage(status, {
          ...order,
          modality,
          payment_method: 'mercadopago',
          payment_status: 'approved',
        })
        expect(text).not.toMatch(/Pagás|pagarla/)
      }
    }
  })

  it('con el pago devuelto, no dice que está paga ni le pide plata', () => {
    const text = getOrderMessage('in_progress', {
      ...order,
      payment_method: 'mercadopago',
      payment_status: 'refunded',
    })
    expect(text).toBe('¡Hola Ana! Tu reserva está *lista para retirar*. ¡Te esperamos!')
  })
})
