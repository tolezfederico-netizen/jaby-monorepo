import type { ProductType } from '@jaby/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '../context/cartReducer'
import {
  canStartPayment,
  getPaymentOutcome,
  getPendingPayment,
  isOnlinePaymentAvailable,
  isPaymentUrl,
  isSameCart,
  PENDING_PAYMENT_STORAGE_KEY,
  setPendingPayment,
  type PendingPayment,
} from './onlinePayment'

const AHORA = Date.parse('2026-12-26T15:00:00Z')
const enMinutos = (minutos: number) => new Date(AHORA + minutos * 60_000).toISOString()

describe('cuándo se ofrece', () => {
  const config = {
    mercadopago_enabled: true,
    mercadopago_delivery_enabled: true,
    show_prices: true,
  }

  it('apagado o con los precios ocultos, nunca', () => {
    for (const modalidad of ['pickup', 'delivery'] as const) {
      expect(isOnlinePaymentAvailable(config, modalidad)).toBe(true)
      expect(isOnlinePaymentAvailable(null, modalidad)).toBe(false)
      expect(isOnlinePaymentAvailable({ ...config, show_prices: false }, modalidad)).toBe(false)
      // El del delivery no hace nada sin el general
      expect(isOnlinePaymentAvailable({ ...config, mercadopago_enabled: false }, modalidad)).toBe(
        false
      )
    }
  })

  it('el delivery se prende aparte', () => {
    const soloRetiro = { ...config, mercadopago_delivery_enabled: false }
    expect(isOnlinePaymentAvailable(soloRetiro, 'pickup')).toBe(true)
    expect(isOnlinePaymentAvailable(soloRetiro, 'delivery')).toBe(false)
  })
})

describe('hasta cuándo se puede pagar', () => {
  it('con 2 minutos o más, y solo si espera el pago', () => {
    const reserva = { status: 'pending_payment' as const, payment_expires_at: enMinutos(2) }
    expect(canStartPayment(reserva, AHORA)).toBe(true)
    expect(canStartPayment(reserva, AHORA + 1)).toBe(false)
    expect(canStartPayment({ ...reserva, payment_expires_at: null }, AHORA)).toBe(false)
    expect(canStartPayment({ ...reserva, status: 'pending' }, AHORA)).toBe(false)
    expect(canStartPayment({ ...reserva, status: 'cancelled' }, AHORA)).toBe(false)
  })
})

describe('qué pasó con el pago', () => {
  it('solo cuenta como paga con el pago aprobado', () => {
    expect(getPaymentOutcome({ status: 'pending', payment_status: 'approved' })).toBe('paid')
    expect(getPaymentOutcome({ status: 'confirmed', payment_status: 'approved' })).toBe('paid')
  })

  it('un rechazo sigue esperando: se puede reintentar', () => {
    expect(getPaymentOutcome({ status: 'pending_payment', payment_status: 'pending' })).toBe(
      'waiting'
    )
    expect(getPaymentOutcome({ status: 'pending_payment', payment_status: 'rejected' })).toBe(
      'waiting'
    )
  })

  it('cancelada, devuelta o inexistente, deja de esperar', () => {
    expect(getPaymentOutcome({ status: 'cancelled', payment_status: 'pending' })).toBe('unpaid')
    expect(getPaymentOutcome({ status: 'cancelled', payment_status: 'in_review' })).toBe('unpaid')
    expect(getPaymentOutcome({ status: 'pending', payment_status: 'refunded' })).toBe('unpaid')
    expect(getPaymentOutcome(null)).toBe('unpaid')
  })
})

describe('carrito', () => {
  const linea = (id: string, quantity: number): CartItem => ({
    product: { id } as ProductType,
    quantity,
  })
  const reservado = [
    { product_id: 'a', name: 'Papas', quantity: 2, price: 500 },
    { product_id: 'b', name: 'Agua', quantity: 1, price: 900 },
  ]

  it('es el mismo aunque cambie el orden', () => {
    expect(isSameCart([linea('b', 1), linea('a', 2)], reservado)).toBe(true)
  })

  it('no es el mismo si cambió algo', () => {
    expect(isSameCart([linea('a', 2)], reservado)).toBe(false)
    expect(isSameCart([linea('a', 3), linea('b', 1)], reservado)).toBe(false)
    expect(isSameCart([linea('a', 2), linea('c', 1)], reservado)).toBe(false)
    expect(isSameCart([linea('a', 2), linea('b', 1), linea('c', 1)], reservado)).toBe(false)
  })
})

describe('dirección del pago', () => {
  it.each([
    'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=1',
    'https://sandbox.mercadopago.com.ar/checkout',
    'https://mercadopago.com/checkout',
  ])('acepta %s', (url) => expect(isPaymentUrl(url)).toBe(true))

  it.each([
    'http://www.mercadopago.com.ar/checkout',
    'https://mercadopago.com.ar.otro.com/checkout',
    'https://otromercadopago.com.ar/checkout',
    'https://www.mercadopago.com.ar@otro.com/',
    'javascript:alert(1)',
    '',
    undefined,
  ])('rechaza %s', (url) => expect(isPaymentUrl(url)).toBe(false))
})

describe('pago pendiente', () => {
  const pendiente: PendingPayment = {
    items: [{ product_id: 'a', name: 'Papas', quantity: 2, price: 500 }],
    total: 1000,
    modality: 'pickup',
    confirmedAt: enMinutos(0),
    order_id: 'reserva',
    public_token: 'codigo',
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
    setPendingPayment(null)
  })

  const conAlmacenamiento = (guardado: Record<string, string> = {}) => {
    const datos = new Map(Object.entries(guardado))
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (clave: string) => datos.get(clave) ?? null,
        setItem: (clave: string, valor: string) => datos.set(clave, valor),
        removeItem: (clave: string) => datos.delete(clave),
      },
    })
    return datos
  }

  it('se guarda y se borra en el dispositivo', () => {
    const datos = conAlmacenamiento()
    setPendingPayment(pendiente)
    expect(getPendingPayment()).toEqual(pendiente)
    expect(JSON.parse(datos.get(PENDING_PAYMENT_STORAGE_KEY)!)).toEqual(pendiente)
    setPendingPayment(null)
    expect(getPendingPayment()).toBeNull()
    expect(datos.size).toBe(0)
  })

  it('sin localStorage sirve mientras la pestaña siga abierta', () => {
    setPendingPayment(pendiente)
    expect(getPendingPayment()).toEqual(pendiente)
  })

  it('se recupera al volver a cargar, salvo que esté roto o sin código', async () => {
    const recargar = async (valor: string) => {
      conAlmacenamiento({ [PENDING_PAYMENT_STORAGE_KEY]: valor })
      vi.resetModules()
      return (await import('./onlinePayment')).getPendingPayment()
    }
    expect(await recargar(JSON.stringify(pendiente))).toEqual(pendiente)
    expect(await recargar(JSON.stringify({ ...pendiente, public_token: undefined }))).toBeNull()
    expect(await recargar('{roto')).toBeNull()
  })
})
