import { describe, expect, it } from 'vitest'
import {
  getCancelReasons,
  getOrderMessage,
  getOrderMessageUrl,
  getPickupReminderUrl,
  getWithdrawalMessageUrl,
} from './orderMessages'

const retiro = { customer_name: 'Ana', order_number: 7, modality: 'pickup' as const }
const envio = { ...retiro, modality: 'delivery' as const }

describe('avisos de una reserva por WhatsApp', () => {
  it('cambian según la modalidad', () => {
    expect(getOrderMessage('confirmed', retiro)).toContain('pagarla en el local')
    expect(getOrderMessage('confirmed', envio)).toContain('Pagás al recibirla')
    expect(getOrderMessage('in_progress', retiro)).toContain('*lista para retirar*')
    expect(getOrderMessage('in_progress', envio)).toContain('*en camino*')
  })

  it('el de cancelación nombra la reserva', () => {
    expect(getOrderMessage('cancelled', retiro)).toContain('#0007 quedó *cancelada*')
    expect(getOrderMessage('cancelled', envio)).toBe(getOrderMessage('cancelled', retiro))
  })

  it('el motivo completa el mensaje y se ofrece solo si tiene sentido', () => {
    expect(getOrderMessage('cancelled', retiro, 'stock')).toContain(
      'quedó *cancelada* porque nos quedamos sin stock.'
    )
    const reasons = (status: 'pending' | 'in_progress', modality: 'pickup' | 'delivery') =>
      getCancelReasons({ status, modality }).map(({ reason }) => reason)
    expect(reasons('pending', 'pickup')).toEqual(['stock', 'customer', 'other'])
    expect(reasons('in_progress', 'pickup')).toContain('not_picked_up')
    expect(reasons('in_progress', 'delivery')).toEqual(['stock', 'customer', 'delivery', 'other'])
  })

  it('ninguno habla de compra, venta ni pedido', () => {
    for (const order of [retiro, envio]) {
      for (const status of ['confirmed', 'in_progress', 'cancelled'] as const) {
        expect(getOrderMessage(status, order)).not.toMatch(/compra|venta|pedido/i)
      }
    }
  })

  it('terminar una reserva no se avisa', () => {
    expect(getOrderMessage('completed', retiro)).toBeNull()
    expect(getOrderMessage('pending', retiro)).toBeNull()
  })

  it('arma el link al teléfono del cliente, con el texto codificado', () => {
    const url = getOrderMessageUrl('cancelled', { ...retiro, customer_phone: '5493815551234' })
    expect(url).toMatch(/^https:\/\/wa\.me\/5493815551234\?text=/)
    expect(url).toContain('%230007')
  })

  it('sin teléfono no hay link', () => {
    expect(getOrderMessageUrl('confirmed', { ...retiro, customer_phone: null })).toBeNull()
  })
})

describe('recordatorio de retiro', () => {
  const lista = { ...retiro, status: 'in_progress' as const, customer_phone: '5493815551234' }

  it('nombra la reserva y no habla de compra, venta ni pedido', () => {
    const url = getPickupReminderUrl(lista) ?? ''
    expect(url).toMatch(/^https:\/\/wa\.me\/5493815551234\?text=/)
    const text = decodeURIComponent(url.split('?text=')[1])
    expect(text).toContain('reserva #0007 está *lista para retirar*')
    expect(text).not.toMatch(/compra|venta|pedido/i)
  })

  it('solo existe para un retiro listo y con teléfono', () => {
    expect(getPickupReminderUrl({ ...lista, modality: 'delivery' })).toBeNull()
    expect(getPickupReminderUrl({ ...lista, status: 'confirmed' })).toBeNull()
    expect(getPickupReminderUrl({ ...lista, status: 'completed' })).toBeNull()
    expect(getPickupReminderUrl({ ...lista, customer_phone: null })).toBeNull()
  })
})

describe('respuesta a un arrepentimiento', () => {
  const request = { code: 'ARR-1A2B3C4D', customer_name: 'Ana' }

  it('lleva el código al teléfono de la solicitud', () => {
    const url = getWithdrawalMessageUrl({ ...request, customer_phone: '5492235550001' })
    expect(url).toContain('https://wa.me/5492235550001?text=')
    expect(decodeURIComponent(url!)).toContain('*ARR-1A2B3C4D*')
  })

  it('sin teléfono (cliente eliminado) no hay enlace', () => {
    expect(getWithdrawalMessageUrl({ ...request, customer_phone: null })).toBeNull()
  })
})
