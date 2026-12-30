import { describe, expect, it } from 'vitest'
import { OrderStatusSchema } from '@jaby/shared'
import type { OrderModalityType, OrderStatusType } from '@jaby/shared'
import { canCancel, canDelete, getNextStep, getPreviousStatus, getStatusLabel } from './orderStatus'

function recorrido(modality: OrderModalityType) {
  const estados: OrderStatusType[] = ['pending']
  for (let paso = getNextStep('pending', modality); paso; ) {
    estados.push(paso.status)
    paso = getNextStep(paso.status, modality)
  }
  return estados.map((status) => getStatusLabel(status, modality))
}

describe('estados de una reserva', () => {
  it('un retiro pasa por "Lista para retirar" antes de "Retirada"', () => {
    expect(recorrido('pickup')).toEqual([
      'Pendiente',
      'Confirmada',
      'Lista para retirar',
      'Retirada',
    ])
  })

  it('un delivery pasa por "En camino" antes de "Entregada"', () => {
    expect(recorrido('delivery')).toEqual(['Pendiente', 'Confirmada', 'En camino', 'Entregada'])
  })

  it('el botón dice qué pasó, según la modalidad', () => {
    expect(getNextStep('confirmed', 'pickup')?.label).toBe('Está lista')
    expect(getNextStep('in_progress', 'pickup')?.label).toBe('Se retiró')
    expect(getNextStep('confirmed', 'delivery')?.label).toBe('Sale en camino')
    expect(getNextStep('in_progress', 'delivery')?.label).toBe('Se entregó')
  })

  it.each(['completed', 'cancelled', 'pending_payment'] as const)(
    '%s no ofrece un paso siguiente',
    (status) => {
      expect(getNextStep(status, 'pickup')).toBeNull()
      expect(getNextStep(status, 'delivery')).toBeNull()
    }
  )

  it('solo se cancela lo abierto y solo se elimina lo cancelado', () => {
    const { options } = OrderStatusSchema
    expect(options.filter(canCancel)).toEqual(['pending', 'confirmed', 'in_progress'])
    expect(options.filter(canDelete)).toEqual(['cancelled'])
  })

  it('todos los estados tienen nombre, también sin modalidad', () => {
    for (const status of OrderStatusSchema.options) {
      expect(getStatusLabel(status)).toBeTruthy()
      expect(getStatusLabel(status, 'pickup')).toBeTruthy()
    }
    expect(getStatusLabel('in_progress')).toBe('En curso')
  })
})

describe('deshacer', () => {
  const fecha = '2026-12-30T12:00:00Z'

  it('cada paso vuelve al anterior', () => {
    expect(getPreviousStatus({ status: 'completed' }, false)).toBe('in_progress')
    expect(getPreviousStatus({ status: 'in_progress' }, false)).toBe('confirmed')
    expect(getPreviousStatus({ status: 'confirmed' }, false)).toBe('pending')
    expect(getPreviousStatus({ status: 'pending' }, false)).toBeNull()
    expect(getPreviousStatus({ status: 'pending_payment' }, false)).toBeNull()
  })

  it('una cancelada vuelve a donde estaba', () => {
    const cancelada = { status: 'cancelled' as const, payment_method: 'on_site' as const }
    expect(getPreviousStatus(cancelada, false)).toBe('pending')
    expect(getPreviousStatus({ ...cancelada, confirmed_at: fecha }, false)).toBe('confirmed')
    expect(
      getPreviousStatus({ ...cancelada, confirmed_at: fecha, in_progress_at: fecha }, false)
    ).toBe('in_progress')
  })

  it('no se ofrece si la base lo va a rechazar', () => {
    const pagada = {
      status: 'completed' as const,
      payment_method: 'mercadopago' as const,
      payment_status: 'approved' as const,
    }
    expect(getPreviousStatus(pagada, false)).toBe('in_progress')
    expect(getPreviousStatus(pagada, true)).toBeNull()
    expect(getPreviousStatus({ ...pagada, payment_status: 'refunded' }, false)).toBeNull()
    expect(getPreviousStatus({ ...pagada, status: 'cancelled' }, false)).toBeNull()
    expect(getPreviousStatus({ status: 'cancelled', anonymized_at: fecha }, false)).toBeNull()
  })
})
