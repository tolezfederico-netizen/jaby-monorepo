import { describe, expect, it } from 'vitest'
import { OrderStatusSchema } from '@jaby/shared'
import type { OrderModalityType, OrderStatusType } from '@jaby/shared'
import { canCancel, canDelete, getNextStep, getStatusLabel } from './orderStatus'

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

  it('el botón dice a qué estado pasa, según la modalidad', () => {
    expect(getNextStep('confirmed', 'pickup')?.label).toBe('Marcar lista para retirar')
    expect(getNextStep('in_progress', 'pickup')?.label).toBe('Marcar retirada')
    expect(getNextStep('confirmed', 'delivery')?.label).toBe('Marcar en camino')
    expect(getNextStep('in_progress', 'delivery')?.label).toBe('Marcar entregada')
  })

  it.each(['completed', 'cancelled', 'pending_payment'] as const)(
    '%s no ofrece un paso siguiente',
    (status) => {
      expect(getNextStep(status, 'pickup')).toBeNull()
      expect(getNextStep(status, 'delivery')).toBeNull()
    }
  )

  it('solo se cancela lo abierto y solo se elimina lo terminado', () => {
    const { options } = OrderStatusSchema
    expect(options.filter(canCancel)).toEqual(['pending', 'confirmed', 'in_progress'])
    expect(options.filter(canDelete)).toEqual(['completed', 'cancelled'])
  })

  it('todos los estados tienen nombre, también sin modalidad', () => {
    for (const status of OrderStatusSchema.options) {
      expect(getStatusLabel(status)).toBeTruthy()
      expect(getStatusLabel(status, 'pickup')).toBeTruthy()
    }
    expect(getStatusLabel('in_progress')).toBe('En curso')
  })
})
