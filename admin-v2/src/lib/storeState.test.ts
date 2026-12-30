import { describe, expect, it } from 'vitest'
import { getArgentinaNow } from '@jaby/shared'
import type { WeeklyScheduleType } from '@jaby/shared'
import { getCutText, getModalityText, getStoreState } from './storeState'

// Miércoles
const at = (time: string) => getArgentinaNow(new Date(`2026-12-30T${time}:00-03:00`))
const everyDay = (ranges: { open: string; close: string }[]) =>
  Array.from({ length: 7 }, () => ranges) as WeeklyScheduleType

const config = {
  is_app_active: true,
  reopens_on: null,
  business_schedule: everyDay([{ open: '10:00', close: '23:00' }]),
}

describe('estado de la tienda', () => {
  it('abierta, dice hasta cuándo', () => {
    expect(getStoreState(config, at('15:00'))).toEqual({
      isTakingOrders: true,
      text: 'Tomando reservas hasta las 23 hs',
    })
  })

  it('cerrada por horario, dice cuándo abre', () => {
    expect(getStoreState(config, at('23:00'))).toEqual({
      isTakingOrders: false,
      text: 'Cerrada, abre mañana a las 10 hs',
    })
    expect(getStoreState(config, at('08:00')).text).toBe('Cerrada, abre hoy a las 10 hs')
  })

  it('después de medianoche sigue abierta', () => {
    const late = { ...config, business_schedule: everyDay([{ open: '18:00', close: '01:00' }]) }
    expect(getStoreState(late, at('00:30')).text).toBe('Tomando reservas hasta la 1 hs')
  })

  it('las 24 horas, no pone hora de cierre', () => {
    const always = { ...config, business_schedule: everyDay([{ open: '00:00', close: '00:00' }]) }
    expect(getStoreState(always, at('15:00')).text).toBe('Tomando reservas')
  })

  it('sin horarios, lo dice', () => {
    expect(getStoreState({ ...config, business_schedule: everyDay([]) }, at('15:00'))).toEqual({
      isTakingOrders: false,
      text: 'Cerrada: no tiene horarios cargados',
    })
  })

  it('la pausa le gana al horario', () => {
    const paused = { ...config, is_app_active: false }
    expect(getStoreState(paused, at('15:00'))).toEqual({
      isTakingOrders: false,
      text: 'Pausada hasta que la actives',
    })
    expect(getStoreState({ ...paused, reopens_on: '2026-12-31' }, at('15:00')).text).toBe(
      'Pausada, vuelve mañana a las 10 hs'
    )
  })
})

describe('delivery', () => {
  const delivery = {
    business_schedule: config.business_schedule,
    delivery_enabled: true,
    delivery_schedule: everyDay([{ open: '18:00', close: '23:00' }]),
    delivery_paused_until: null,
  }
  const cut = { ...delivery, delivery_paused_until: '2026-12-31T00:00:00-03:00' }

  it('dice cómo se puede reservar', () => {
    expect(getModalityText(delivery, at('20:00'))).toBe('Retiro y delivery.')
    expect(getModalityText(delivery, at('15:00'))).toBe(
      'Solo retiro por ahora. El delivery empieza hoy a las 18 hs.'
    )
    expect(getModalityText({ ...delivery, delivery_enabled: false }, at('20:00'))).toBe(
      'Solo retiro en el local.'
    )
    expect(getModalityText({ ...delivery, delivery_schedule: everyDay([]) }, at('20:00'))).toMatch(
      /no coincide/
    )
  })

  it('cortado, dice cuándo vuelve', () => {
    expect(getModalityText(cut, at('20:00'))).toBe(
      'Solo retiro. El delivery está cortado y vuelve solo mañana a las 18 hs.'
    )
    expect(getCutText({ ...cut, delivery_enabled: false }, at('20:00'))).toBeNull()
    expect(getCutText(delivery, at('20:00'))).toBeNull()
  })
})
