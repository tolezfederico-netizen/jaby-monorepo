import { describe, expect, it } from 'vitest'
import { getOrderMessage, getOrderMessageUrl, getPickupReminderUrl } from './orderMessages'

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
