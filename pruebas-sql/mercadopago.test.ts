import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getTrackingPath } from '../client/src/lib/orderTracking'
import {
  buildItems,
  buildPreference,
  type PayableItem,
  type PayableOrder,
} from '../supabase/functions/mp-create-preference/preference'
import { isValidSignature } from '../supabase/functions/mp-webhook/signature'
import { como, crearBase } from './base'

const RESERVA: PayableOrder = {
  id: '00000000-0000-4000-8000-000000000001',
  public_token: '00000000-0000-4000-8000-000000000002',
  modality: 'pickup',
  total: 3000.3,
  delivery_cost: null,
  created_at: '2026-12-25T15:00:00+00:00',
  payment_expires_at: '2026-12-25T15:15:00+00:00',
}
const GASEOSA: PayableItem = {
  id: 'g',
  product_name: 'Gaseosa',
  quantity: 3,
  unit_price: 1000.1,
}
const URLS = {
  site: 'https://tienda.com/',
  notification: 'https://base.co/functions/v1/mp-webhook',
}

const renglones = (cambios: Partial<PayableOrder>, items = [GASEOSA]) =>
  buildItems({ ...RESERVA, ...cambios }, items)?.map((i) => [i.title, i.quantity, i.unit_price])

describe('lo que se cobra', () => {
  it('suma exacto aunque haya centavos', () => {
    expect(renglones({})).toEqual([['Gaseosa', 3, 1000.1]])
  })

  it('el envío va como un renglón más', () => {
    expect(renglones({ modality: 'delivery', delivery_cost: 700, total: 3700.3 })).toEqual([
      ['Gaseosa', 3, 1000.1],
      ['Envío a domicilio', 1, 700],
    ])
  })

  it('lo que vale $0 no va', () => {
    const regalo = { ...GASEOSA, product_name: 'Regalo', unit_price: 0 }
    expect(renglones({ modality: 'delivery', delivery_cost: 0 }, [GASEOSA, regalo])).toEqual([
      ['Gaseosa', 3, 1000.1],
    ])
  })

  it.each([
    ['falta el envío en el total', { modality: 'delivery', delivery_cost: 700 }],
    ['un centavo de diferencia', { total: 3000.31 }],
    ['total en cero', { total: 0 }],
  ])('no se cobra: %s', (_, cambios) => {
    expect(renglones(cambios)).toBeUndefined()
  })

  it.each([
    ['sin productos', []],
    ['precio negativo', [{ ...GASEOSA, unit_price: -1000.1 }]],
    ['precio con más de dos decimales', [{ ...GASEOSA, unit_price: 1000.105 }]],
    ['cantidad inválida', [{ ...GASEOSA, quantity: 1.5 }]],
  ])('no se cobra: %s', (_, items) => {
    expect(renglones({}, items)).toBeUndefined()
  })
})

describe('preferencia', () => {
  it('vence con la reserva y no acepta efectivo ni pagos pendientes', () => {
    expect(buildPreference(RESERVA, [GASEOSA], URLS)).toMatchObject({
      external_reference: RESERVA.id,
      notification_url: URLS.notification,
      expires: true,
      expiration_date_from: '2026-12-25T15:00:00.000+00:00',
      expiration_date_to: '2026-12-25T15:15:00.000+00:00',
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
      binary_mode: true,
    })
  })

  it('vuelve a la página de la reserva', () => {
    const url = `https://tienda.com${getTrackingPath(RESERVA.id, RESERVA.public_token)}`
    expect(buildPreference(RESERVA, [GASEOSA], URLS)).toMatchObject({
      back_urls: { success: url, pending: url, failure: url },
      auto_return: 'approved',
    })
  })

  it.each(['', 'http://localhost:5173'])('sin https (%s) no pide el regreso', (site) => {
    const preferencia = buildPreference(RESERVA, [GASEOSA], { ...URLS, site })
    expect(preferencia).not.toBeNull()
    expect(preferencia).not.toHaveProperty('back_urls')
    expect(preferencia).not.toHaveProperty('auto_return')
  })

  it('si la suma no da, no hay preferencia', () => {
    expect(buildPreference({ ...RESERVA, total: 1 }, [GASEOSA], URLS)).toBeNull()
  })
})

// Con una reserva de verdad: lo que guarda create_order se puede cobrar, y no salen datos del cliente.
describe('con una reserva de la base', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await crearBase()
    await db.exec(`
      insert into categories (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Varios');
      insert into products (id, name, price, category_id) values
        ('00000000-0000-0000-0000-0000000000d1', 'Alfajor', 899.99, '00000000-0000-0000-0000-0000000000c1'),
        ('00000000-0000-0000-0000-0000000000d2', 'Agua', 0.1, '00000000-0000-0000-0000-0000000000c1');
      insert into store_config (
        store_name, address, whatsapp_number, is_app_active, business_hours_open, business_hours_close,
        delivery_enabled, delivery_hours_open, delivery_hours_close, delivery_cost,
        delivery_minimum_order, show_prices, mercadopago_enabled, mercadopago_delivery_enabled
      ) values (
        'Local', 'Calle 1', '5491100000000', true, '00:00', '00:00',
        true, '00:00', '00:00', 1250.5, 0, true, true, true
      );
    `)
  }, 60_000)

  afterAll(() => db?.close())

  it('la suma da el total y no viajan datos personales', async () => {
    const pedido = {
      modality: 'delivery',
      customer_name: 'Nombre Secreto',
      customer_phone: '5491123456789',
      customer_address: 'Domicilio 123',
      notes: 'Nota privada',
      payment_method: 'mercadopago',
      is_adult: true,
      items: [
        { product_id: '00000000-0000-0000-0000-0000000000d1', product_name: 'x', quantity: 7 },
        { product_id: '00000000-0000-0000-0000-0000000000d2', product_name: 'x', quantity: 3 },
      ],
    }
    await como(db, 'service_role', (tx) =>
      tx.query('select public.create_order($1::jsonb)', [JSON.stringify(pedido)])
    )
    // Como la lee la función: numeric llega como número y las fechas como texto
    const { rows } = await db.query<{ reserva: PayableOrder; items: PayableItem[] }>(`
      select to_jsonb(o) as reserva,
        (select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id) as items
      from orders o
    `)
    const { reserva, items } = rows[0]
    expect(reserva.total).toBe(7550.73)

    const preferencia = JSON.stringify(buildPreference(reserva, items, URLS))
    expect(preferencia).toContain('Alfajor')
    expect(preferencia).toContain('1250.5')
    expect(preferencia).not.toMatch(/Secreto|5491123456789|Domicilio 123|privada/)
  })
})

describe('firma del aviso', () => {
  // Calculadas aparte, con Python: HMAC-SHA256 de "id:…;request-id:…;ts:…;"
  const FIRMA = 'b4fe0cc97dfe2032214ce5c99cfd7e02e0c2b38e14ca53eda944e5a572553e1c'
  const FIRMA_SIN_REQUEST_ID = '3aa455b2165d525affc7f9dc23670b0d28b696e2e0701e6dc85e3d86c42b3682'
  const validar = (
    firma: string | null,
    { clave = 'clave-de-prueba', requestId = 'abc-123' as string | null, pago = '123456789' } = {}
  ) => isValidSignature(clave, firma, requestId, pago)

  it('acepta la de Mercado Pago', async () => {
    expect(await validar(`ts=1704908010,v1=${FIRMA}`)).toBe(true)
    expect(await validar(`ts=1704908010, v1=${FIRMA}`)).toBe(true)
    expect(await validar(`ts=1704908010,v1=${FIRMA_SIN_REQUEST_ID}`, { requestId: null })).toBe(
      true
    )
  })

  it('rechaza si cambia el pago, la hora, el aviso o la clave', async () => {
    const firma = `ts=1704908010,v1=${FIRMA}`
    expect(await validar(firma, { pago: '123456780' })).toBe(false)
    expect(await validar(firma, { requestId: 'otro' })).toBe(false)
    expect(await validar(firma, { requestId: null })).toBe(false)
    expect(await validar(firma, { clave: 'otra' })).toBe(false)
    expect(await validar(`ts=1704908011,v1=${FIRMA}`)).toBe(false)
  })

  it.each([null, '', 'ts=1704908010', `v1=${FIRMA}`, 'ts=1704908010,v1=', 'ts=a,v1=zz', 'nada'])(
    'rechaza una firma incompleta: %s',
    async (firma) => {
      expect(await validar(firma)).toBe(false)
    }
  )

  it('sin clave cargada rechaza todo', async () => {
    expect(await validar(`ts=1704908010,v1=${FIRMA}`, { clave: '' })).toBe(false)
  })
})
