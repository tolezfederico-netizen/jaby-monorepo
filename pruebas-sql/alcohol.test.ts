import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CERVEZA = '00000000-0000-0000-0000-0000000000d1'
const GALLETITAS = '00000000-0000-0000-0000-0000000000d2'
const CIGARRILLOS = '00000000-0000-0000-0000-0000000000d4'
const SIN_DEFINIR = '00000000-0000-0000-0000-0000000000d3'
const ENVIO = { modality: 'delivery', customer_address: 'Calle 1' }

// Las horas se arman alrededor de la actual: la base usa su propio reloj.
const enMinutos = (minutos: number) =>
  `((now() at time zone 'America/Argentina/Buenos_Aires') + interval '${minutos} minutes')::time`
const franja = (modalidad: 'pickup' | 'delivery', desde: number, hasta: number) =>
  `update store_config set alcohol_${modalidad}_open = ${enMinutos(desde)},
   alcohol_${modalidad}_close = ${enMinutos(hasta)}`

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name, age_restriction) values
      ('00000000-0000-0000-0000-0000000000c1', 'Cervezas', 'alcohol'),
      ('00000000-0000-0000-0000-0000000000c2', 'Galletitas', 'none'),
      ('00000000-0000-0000-0000-0000000000c4', 'Cigarrillos', 'adults');
    insert into categories (id, name) values
      ('00000000-0000-0000-0000-0000000000c3', 'Sin definir');
    insert into products (id, name, price, category_id) values
      ('${CERVEZA}', 'Cerveza', 1000, '00000000-0000-0000-0000-0000000000c1'),
      ('${GALLETITAS}', 'Galletitas', 500, '00000000-0000-0000-0000-0000000000c2'),
      ('${SIN_DEFINIR}', 'Otro', 500, '00000000-0000-0000-0000-0000000000c3'),
      ('${CIGARRILLOS}', 'Cigarrillos', 500, '00000000-0000-0000-0000-0000000000c4');
    insert into store_config (
      store_name, address, whatsapp_number, business_hours_open, business_hours_close,
      delivery_enabled, delivery_hours_open, delivery_hours_close,
      mercadopago_enabled, mercadopago_delivery_enabled
    ) values (
      'Local', 'Calle 1', '5491100000000', '00:00', '00:00', true, '00:00', '00:00', true, true
    );
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from orders; delete from customers;
    update store_config set alcohol_pickup_open = null, alcohol_pickup_close = null,
      alcohol_delivery_open = null, alcohol_delivery_close = null;
  `)
)

afterAll(() => db?.close())

async function reservar(productos: string[], cambios: Record<string, unknown> = {}) {
  const pedido = {
    modality: 'pickup',
    customer_name: 'Cliente',
    customer_phone: '5491123456789',
    items: productos.map((id) => ({ product_id: id, product_name: 'x', quantity: 1 })),
    ...cambios,
  }
  await como(db, 'service_role', (tx) =>
    tx.query('select public.create_order($1::jsonb)', [JSON.stringify(pedido)])
  )
}

async function reservas() {
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from orders')
  return rows[0].n
}

describe('mayoría de edad', () => {
  it('sin alcohol no se pide', async () => {
    await reservar([GALLETITAS])
    expect(await reservas()).toBe(1)
  })

  it.each([
    ['con alcohol', [GALLETITAS, CERVEZA]],
    ['con cigarrillos', [CIGARRILLOS]],
    ['con una categoría sin definir', [SIN_DEFINIR]],
    ['aunque el último producto no tenga alcohol', [CERVEZA, GALLETITAS]],
  ])('%s, sin declararla se rechaza', async (_, productos) => {
    for (const is_adult of [undefined, false]) {
      await expect(reservar(productos, { is_adult })).rejects.toMatchObject({
        message: expect.stringMatching(/mayor de 18 años/),
        code: 'P0001',
      })
    }
    expect(await reservas()).toBe(0)
    await reservar(productos, { is_adult: true })
    expect(await reservas()).toBe(1)
  })
})

describe('horario de venta', () => {
  const adulto = { is_adult: true }

  it('fuera de hora se rechaza y dice el horario', async () => {
    await db.exec(franja('pickup', 60, 120))
    await expect(reservar([CERVEZA], adulto)).rejects.toThrow(
      /^Las bebidas alcohólicas se pueden reservar para retiro de \d\d:\d\d a \d\d:\d\d\. Sacalas/
    )
    expect(await reservas()).toBe(0)
  })

  it('no frena lo que no tiene alcohol ni lo que está sin definir', async () => {
    await db.exec(franja('pickup', 60, 120))
    await reservar([GALLETITAS, CIGARRILLOS, SIN_DEFINIR], adulto)
    expect(await reservas()).toBe(1)
  })

  it('cada modalidad tiene el suyo', async () => {
    await db.exec(franja('delivery', 60, 120))
    await reservar([CERVEZA], adulto)
    await expect(reservar([CERVEZA], { ...adulto, ...ENVIO })).rejects.toThrow(/para delivery de/)
    await db.exec(franja('delivery', -60, 60))
    await reservar([CERVEZA], { ...adulto, ...ENVIO })
    expect(await reservas()).toBe(2)
  })

  it('online, también tienen que entrar los 15 minutos para pagar', async () => {
    const online = { ...adulto, payment_method: 'mercadopago' }
    await db.exec(franja('pickup', -60, 10))
    await expect(reservar([CERVEZA], online)).rejects.toThrow(/Elegí pagar al retirar/)
    await reservar([GALLETITAS], online)
    await reservar([CERVEZA], adulto)
    await db.exec(franja('pickup', -60, 20))
    await reservar([CERVEZA], online)
    expect(await reservas()).toBe(3)
  })

  it.each([
    [`alcohol_pickup_open = '10:00'`],
    [`alcohol_delivery_close = '10:00'`],
    [`alcohol_pickup_open = '10:00', alcohol_pickup_close = '10:00'`],
  ])('no se guarda a medias ni con horas iguales: %s', async (cambio) => {
    await expect(db.exec(`update store_config set ${cambio}`)).rejects.toMatchObject({
      code: '23514',
    })
  })
})

describe('permisos', () => {
  const marcar = (rol: Rol) =>
    como(db, rol, (tx) =>
      tx.query(
        `update categories set age_restriction = age_restriction where name = 'Cervezas' returning id`
      )
    )
  const configurar = (rol: Rol) =>
    como(db, rol, (tx) =>
      tx.query(
        'update store_config set alcohol_pickup_open = null, alcohol_pickup_close = null returning id'
      )
    )

  it('la marca y el horario los cambia solo un administrador', async () => {
    for (const rol of ['anon', 'authenticated'] as const) {
      expect((await marcar(rol)).rows).toEqual([])
      expect((await configurar(rol)).rows).toEqual([])
    }
    expect((await marcar('admin')).rows).toHaveLength(1)
    expect((await configurar('admin')).rows).toHaveLength(1)
  })

  it('la tienda los puede leer', async () => {
    const { rows } = await como(db, 'anon', (tx) =>
      tx.query('select age_restriction as r from categories order by name')
    )
    expect(rows).toEqual([{ r: 'alcohol' }, { r: 'adults' }, { r: 'none' }, { r: null }])
  })
})
