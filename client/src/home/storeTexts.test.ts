import { describe, expect, it } from 'vitest'
import { getArgentinaNow } from '@jaby/shared'
import type { CategoryType, ProductType, StoreConfigType } from '@jaby/shared'
import {
  getDayMoment,
  getHeroText,
  getStatusText,
  getPayMoments,
  getQuestions,
  getReturnSteps,
  getReturnText,
  getStoreFacts,
  getSampleProducts,
  getStoreOffer,
  getTodayDelivery,
} from './storeTexts'

const base = {
  show_prices: true,
  delivery_enabled: false,
  mercadopago_enabled: false,
  mercadopago_delivery_enabled: false,
} as StoreConfigType

const withDelivery = { ...base, delivery_enabled: true }
const withOnline = { ...base, mercadopago_enabled: true }
const withBoth = { ...withDelivery, ...withOnline, delivery_enabled: true }

const category = (id: string, age_restriction: CategoryType['age_restriction']) =>
  ({ id, name: id, age_restriction }) as CategoryType

/** Todo lo que cuenta la portada con esa configuración. */
function allTexts(config: StoreConfigType, categories: CategoryType[] = []): string {
  const offer = getStoreOffer(config)
  return [
    getHeroText(offer),
    getPayMoments(offer),
    getReturnText(offer),
    ...getReturnSteps(offer),
    ...getQuestions(config, categories).flatMap(({ q, a }) => [q, a]),
  ].join('\n')
}

describe('lo que el comercio no ofrece no se nombra', () => {
  it('sin delivery ni pago online', () => {
    const text = allTexts(base)
    expect(text).not.toMatch(/delivery|env[ií]o|recib|camino|direcci/i)
    expect(text).not.toMatch(/mercado pago|arrepent|18/i)
    expect(text).toContain('No. Reservás sin pagar')
  })

  it('con delivery y sin pago online', () => {
    const text = allTexts(withDelivery)
    expect(text).toContain('al retirar o al recibir')
    expect(text).toContain('¿Hacen envíos?')
    expect(text).toContain('En camino')
    expect(text).not.toMatch(/mercado pago/i)
  })

  it('con pago online y sin delivery', () => {
    const text = allTexts(withOnline)
    expect(text).toContain('al retirar u online con Mercado Pago')
    expect(text).not.toContain('¿Tengo que pagar online?')
    expect(text).not.toMatch(/delivery|env[ií]o|al recibir|camino/i)
  })

  it('con los precios ocultos no se paga online ni se habla de precios', () => {
    const text = allTexts({ ...withBoth, show_prices: false })
    expect(text).not.toMatch(/mercado pago|precio/i)
  })
})

describe('pago online del delivery', () => {
  it('avisa si el delivery se paga solo al recibir', () => {
    expect(allTexts(withBoth)).toContain('El delivery se paga al recibirlo.')
  })

  it('no lo avisa si también se paga online', () => {
    const config = { ...withBoth, mercadopago_delivery_enabled: true }
    expect(allTexts(config)).not.toContain('El delivery se paga al recibirlo.')
  })
})

describe('productos para mayores de 18', () => {
  const hours = { alcohol_pickup_open: '08:00:00', alcohol_pickup_close: '23:00:00' }

  it('con alcohol dice el horario, si hay', () => {
    const text = allTexts({ ...base, ...hours }, [category('vinos', 'alcohol')])
    expect(text).toContain('mayor de edad')
    expect(text).toContain('para retirar, de 08:00 a 23:00')
  })

  it('con cigarrillos no habla de bebidas', () => {
    const text = allTexts({ ...base, ...hours }, [category('cigarrillos', 'adults')])
    expect(text).toContain('mayor de edad')
    expect(text).not.toMatch(/alcohólicas/)
  })

  it('una categoría sin definir no alcanza para nombrarlos', () => {
    expect(allTexts(base, [category('varios', null)])).not.toContain('mayor de edad')
  })
})

describe('ejemplo del mensaje', () => {
  const product = (id: string, category_id: string, extra: Partial<ProductType> = {}) =>
    ({
      id,
      category_id,
      is_active: true,
      is_out_of_stock: false,
      stock: null,
      ...extra,
    }) as ProductType
  const categories = [category('vinos', 'alcohol'), category('snacks', 'none')]

  it('evita lo agotado y lo que es para mayores', () => {
    const products = [
      product('vino', 'vinos'),
      product('papas', 'snacks', { stock: 0 }),
      product('maní', 'snacks'),
    ]
    expect(getSampleProducts(products, categories).map(({ id }) => id)).toEqual(['maní'])
  })

  it('si la tienda vende solo productos para mayores, usa esos', () => {
    expect(getSampleProducts([product('vino', 'vinos')], categories)).toHaveLength(1)
  })
})

describe('delivery de hoy', () => {
  // Miércoles a las 15 h
  const now = getArgentinaNow(new Date('2026-12-30T15:00:00-03:00'))
  const config = {
    ...withDelivery,
    delivery_schedule: Array(7).fill([{ open: '18:00', close: '23:00' }]),
  } as StoreConfigType
  const cutUntil = (delivery_paused_until: string) =>
    getTodayDelivery({ ...config, delivery_paused_until }, now)

  it('dice el horario, o que ya no hay si se cortó por hoy', () => {
    expect(getTodayDelivery(config, now)).toBe('18 a 23 hs')
    expect(cutUntil('2026-12-31T03:00:00+00:00')).toBe('por hoy no hay más')
  })

  it('un corte vencido, o solo del turno de anoche, no cuenta', () => {
    expect(cutUntil('2026-12-30T03:00:00+00:00')).toBe('18 a 23 hs')
    expect(cutUntil('2026-12-30T16:00:00-03:00')).toBe('18 a 23 hs')
  })
})

describe('getStoreFacts', () => {
  const config = {
    ...withDelivery,
    address: 'Calle 123',
    delivery_cost: 500,
    delivery_minimum_order: 5000,
    is_app_active: false,
  } as StoreConfigType
  const text = (value: StoreConfigType) =>
    getStoreFacts(value, 0)
      .flatMap((fact) => [fact.title, fact.text])
      .join('\n')

  it('dice el envío y el mínimo', () => {
    expect(text(config)).toMatch(/Retiro o delivery\nCalle 123 · envío .*500 · mínimo .*5\.000/)
  })

  it('con los precios ocultos, ningún importe', () => {
    expect(text({ ...config, show_prices: false })).not.toContain('$')
  })

  it('sin delivery no lo nombra, y en pausa no dice horario', () => {
    expect(text({ ...config, delivery_enabled: false })).not.toMatch(/delivery|env[ií]o|Horario/i)
  })
})

describe('cómo está el local ahora', () => {
  const status = { isAppActive: true, isStoreOpen: true, closesAt: null, reopensAt: null }

  it('abierto, cerrado y en pausa', () => {
    expect(getStatusText({ ...status, closesAt: 'a las 23 hs' })).toBe(
      'Abierto · cierra a las 23 hs'
    )
    expect(getStatusText(status)).toBe('Abierto')
    expect(getStatusText({ ...status, isStoreOpen: false, reopensAt: 'mañana a las 9 hs' })).toBe(
      'Cerrado · abre mañana a las 9 hs'
    )
    expect(getStatusText({ ...status, isAppActive: false })).toBe('En pausa por ahora')
  })

  it('el cielo según la hora', () => {
    const at = (hour: number) => getDayMoment(hour * 60)
    expect([6, 7, 17, 18, 19, 20].map(at)).toEqual([
      'noche',
      'dia',
      'dia',
      'atardecer',
      'atardecer',
      'noche',
    ])
  })
})
