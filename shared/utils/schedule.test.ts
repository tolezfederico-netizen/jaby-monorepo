import { describe, expect, it } from 'vitest'
import type { WeeklyScheduleType } from '../types'
import {
  dateToMinutes,
  formatClosing,
  formatMoment,
  formatRanges,
  getArgentinaNow,
  getDeliveryCut,
  getNextClosing,
  getNextDelivery,
  getNextOpening,
  getPauseEnd,
  getReopenDateLimits,
  getScheduleError,
  getScheduleLines,
  isOpenAt,
} from './schedule'

/** "10:00-14:00 20:00-02:00" → franjas de un día. */
const day = (text: string) =>
  text
    .split(' ')
    .filter(Boolean)
    .map((range) => ({ open: range.split('-')[0], close: range.split('-')[1] }))
const week = (...days: string[]): WeeklyScheduleType => days.map(day)
const everyDay = (text: string) => week(...Array<string>(7).fill(text))

// El 4/1/2027 es lunes
const at = (dayOfMonth: number, time: string) =>
  dateToMinutes(`2027-01-${String(dayOfMonth).padStart(2, '0')}`) +
  Number(time.slice(0, 2)) * 60 +
  Number(time.slice(3))

const KIOSK = week('', '9:00-13:00 17:00-20:30', '', '', '20:00-02:00', '20:00-02:00', '').map(
  (ranges) => ranges.map(({ open, close }) => ({ open: open.padStart(5, '0'), close }))
)

describe('getArgentinaNow', () => {
  it('usa la hora argentina, también al cambiar de día y de año', () => {
    expect(getArgentinaNow(new Date('2027-01-01T02:59:40Z'))).toBe(
      dateToMinutes('2026-12-31') + 23 * 60 + 59
    )
    expect(getArgentinaNow(new Date('2027-01-01T03:00:00Z'))).toBe(dateToMinutes('2027-01-01'))
  })
})

describe('isOpenAt', () => {
  it.each([
    ['lunes cerrado', 4, '12:00', false],
    ['martes antes de abrir', 5, '08:59', false],
    ['martes al abrir', 5, '09:00', true],
    ['martes al cerrar la primera franja', 5, '13:00', false],
    ['martes en el corte', 5, '15:00', false],
    ['martes en la segunda franja', 5, '20:29', true],
    ['viernes a la madrugada', 8, '01:00', false],
    ['viernes a la noche', 8, '23:59', true],
    ['sábado a la madrugada, del viernes', 9, '01:59', true],
    ['sábado al cierre del viernes', 9, '02:00', false],
    ['domingo cerrado, a la madrugada del sábado', 10, '00:30', true],
    ['domingo cerrado, a la noche', 10, '21:00', false],
  ])('%s', (_, dayOfMonth, time, expected) => {
    expect(isOpenAt(KIOSK, at(dayOfMonth, time))).toBe(expected)
  })

  it('el domingo a la noche sigue el lunes', () => {
    const schedule = week('', '', '', '', '', '', '22:00-03:00')
    expect(isOpenAt(schedule, at(11, '02:59'))).toBe(true)
    expect(isOpenAt(schedule, at(11, '03:00'))).toBe(false)
  })

  it('con horas iguales dura 24 horas desde la apertura', () => {
    const schedule = week('', '09:00-09:00', '', '', '', '', '')
    expect(isOpenAt(schedule, at(5, '08:59'))).toBe(false)
    expect(isOpenAt(schedule, at(5, '09:00'))).toBe(true)
    expect(isOpenAt(schedule, at(6, '08:59'))).toBe(true)
    expect(isOpenAt(schedule, at(6, '09:00'))).toBe(false)
  })
})

describe('getNextOpening', () => {
  const next = (schedules: WeeklyScheduleType[], from: number) => {
    const opening = getNextOpening(schedules, from)
    return opening === null ? null : formatMoment(opening, from)
  }

  it.each([
    [5, '08:00', 'hoy a las 9 hs'],
    [5, '14:00', 'hoy a las 17 hs'],
    [4, '23:00', 'mañana a las 9 hs'],
    [5, '21:00', 'el viernes a las 20 hs'],
    [10, '03:00', 'el martes a las 9 hs'],
  ])('día %i a las %s: %s', (dayOfMonth, time, expected) => {
    expect(next([KIOSK], at(dayOfMonth, time))).toBe(expected)
  })

  it('si abre un solo día y ya cerró, es el de la semana que viene, con la fecha', () => {
    const schedule = week('10:00-12:00', '', '', '', '', '', '')
    expect(next([schedule], at(4, '13:00'))).toBe('el lunes 11/1 a las 10 hs')
  })

  it('el delivery espera a que también abra el local', () => {
    const delivery = everyDay('18:00-23:00')
    expect(next([KIOSK, delivery], at(5, '12:00'))).toBe('hoy a las 18 hs')
    expect(next([KIOSK, delivery], at(6, '12:00'))).toBe('el viernes a las 20 hs')
  })

  it('sin ningún día abierto, o si nunca coinciden, no hay próxima apertura', () => {
    expect(next([everyDay('')], at(4, '10:00'))).toBeNull()
    expect(next([everyDay('10:00-12:00'), everyDay('13:00-14:00')], at(4, '10:00'))).toBeNull()
  })
})

describe('getNextClosing', () => {
  const next = (schedules: WeeklyScheduleType[], from: number) => {
    const closing = getNextClosing(schedules, from)
    return closing === null ? null : formatClosing(closing, from)
  }

  it('dice el cierre del turno en curso, aunque sea del día anterior', () => {
    expect(next([KIOSK], at(8, '21:00'))).toBe('a las 2 hs')
    expect(next([KIOSK], at(9, '01:00'))).toBe('a las 2 hs')
    expect(next([everyDay('10:00-01:00')], at(4, '12:00'))).toBe('a la 1 hs')
    expect(next([everyDay('10:00-00:00')], at(4, '12:00'))).toBe('a las 24 hs')
  })

  it('el delivery termina cuando cierra el primero de los dos', () => {
    expect(next([everyDay('10:00-20:00'), everyDay('18:00-23:00')], at(4, '19:00'))).toBe(
      'a las 20 hs'
    )
  })

  it('las franjas pegadas cuentan como una', () => {
    const weekend = week('', '', '', '', '', '00:00-00:00', '00:00-00:00')
    expect(next([weekend], at(9, '10:00'))).toBe('el lunes a las 0 hs')
  })

  it('abierto siempre, no cierra', () => {
    expect(next([everyDay('00:00-00:00')], at(4, '10:00'))).toBeNull()
    expect(next([everyDay('09:00-09:00')], at(4, '10:00'))).toBeNull()
  })
})

describe('textos', () => {
  it.each([
    ['', 'Cerrado'],
    ['09:00-18:00', '9 a 18 hs'],
    ['09:30-13:00 17:00-20:30', '9:30 a 13 y 17 a 20:30 hs'],
    ['18:00-00:00', '18 a 24 hs'],
    ['20:00-02:00', '20 a 2 hs'],
    ['00:00-00:00', 'Las 24 horas'],
    ['09:00-09:00', '24 horas desde las 9 hs'],
  ])('franjas "%s": %s', (text, expected) => {
    expect(formatRanges(day(text))).toBe(expected)
  })

  it('junta los días seguidos que tienen el mismo horario', () => {
    expect(getScheduleLines(everyDay('09:00-18:00'))).toEqual([
      { days: 'Todos los días', hours: '9 a 18 hs' },
    ])
    expect(getScheduleLines(KIOSK)).toEqual([
      { days: 'Lunes', hours: 'Cerrado' },
      { days: 'Martes', hours: '9 a 13 y 17 a 20:30 hs' },
      { days: 'Miércoles y jueves', hours: 'Cerrado' },
      { days: 'Viernes y sábado', hours: '20 a 2 hs' },
      { days: 'Domingo', hours: 'Cerrado' },
    ])
  })
})

describe('getScheduleError', () => {
  it.each(['', '09:00-18:00', '20:00-02:00', '09:00-09:00', '09:00-13:00 13:00-02:00'])(
    'acepta "%s"',
    (text) => {
      expect(getScheduleError(everyDay(text))).toBeNull()
    }
  )

  it.each([
    ['09:00-', /^Miércoles: completá/],
    ['20:00-02:00 03:00-05:00', /^Miércoles: solo la segunda/],
    ['09:00-13:00 12:00-20:00', /^Miércoles: la segunda franja/],
    ['09:00-13:00 17:00-17:00', /no pueden ser iguales/],
    ['09:00-10:00 11:00-12:00 13:00-14:00', /hasta 2 franjas/],
  ])('rechaza "%s"', (text, expected) => {
    expect(getScheduleError(week('', '', text, '', '', '', ''))).toMatch(expected)
  })
})

describe('pausa', () => {
  const now = at(4, '22:00')

  it('vuelve en la primera apertura de ese día, no en la madrugada del turno anterior', () => {
    expect(getPauseEnd(everyDay('20:00-02:00'), '2027-01-15', now)).toBe(at(15, '20:00'))
    expect(formatMoment(at(15, '20:00'), now)).toBe('el viernes 15/1 a las 20 hs')
  })

  it('si ese día está cerrado, en la siguiente', () => {
    expect(getPauseEnd(KIOSK, '2027-01-13', now)).toBe(at(15, '20:00'))
  })

  it('sin fecha no se sabe', () => {
    expect(getPauseEnd(KIOSK, null, now)).toBeNull()
  })

  it('se puede elegir de mañana a un año', () => {
    expect(getReopenDateLimits(now)).toEqual({ min: '2027-01-05', max: '2028-01-04' })
  })
})

describe('delivery cortado por hoy', () => {
  // Lunes a las 21 h, cortado hasta las 0 h del martes
  const now = at(4, '21:00')
  const config = (business: string, delivery: string, until: string | null) => ({
    business_schedule: everyDay(business),
    delivery_schedule: everyDay(delivery),
    delivery_paused_until: until,
  })
  const midnight = '2027-01-05T03:00:00+00:00'

  it('cuenta hasta esa hora', () => {
    const cut = { delivery_paused_until: midnight }
    expect(getDeliveryCut(cut, now)).toBe(at(5, '00:00'))
    expect(getDeliveryCut(cut, at(5, '00:00'))).toBeNull()
    expect(getDeliveryCut({ delivery_paused_until: null }, now)).toBeNull()
    expect(getDeliveryCut({}, now)).toBeNull()
  })

  it('vuelve en el turno siguiente', () => {
    expect(getNextDelivery(config('10:00-23:00', '18:00-23:00', midnight), now)).toBe(
      at(5, '18:00')
    )
    expect(
      getNextDelivery(config('10:00-02:00', '18:00-02:00', '2027-01-05T02:00:00-03:00'), now)
    ).toBe(at(5, '18:00'))
  })

  it('si a esa hora ya hay delivery, vuelve ahí mismo', () => {
    expect(getNextDelivery(config('00:00-00:00', '00:00-00:00', midnight), now)).toBe(
      at(5, '00:00')
    )
  })

  it('sin corte, es ahora o la próxima apertura', () => {
    expect(getNextDelivery(config('10:00-23:00', '18:00-23:00', null), now)).toBe(now)
    expect(getNextDelivery(config('10:00-23:00', '', null), now)).toBeNull()
  })
})
