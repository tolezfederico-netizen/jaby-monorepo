import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const PAPAS = '00000000-0000-0000-0000-0000000000d2'
const AGOTADO = '00000000-0000-0000-0000-0000000000d3'
const PAUSADO = '00000000-0000-0000-0000-0000000000d4'
const SIN_PRECIO = '00000000-0000-0000-0000-0000000000d5'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000d9'
const CLAVE = '00000000-0000-4000-8000-0000000000e1'
const OTRA_CLAVE = '00000000-0000-4000-8000-0000000000e2'
const TELEFONO = '5491123456789'

// Apertura y cierre iguales: abierto todo el día.
const CONFIG = `
is_app_active = true, business_hours_open = '00:00', business_hours_close = '00:00',
delivery_enabled = true, delivery_hours_open = '00:00', delivery_hours_close = '00:00',
delivery_cost = 700, delivery_minimum_order = 1500.5
`

interface Respuesta {
  order_id: string
  public_token: string
  order_number: number
  total: number
  delivery_cost: number
  items: { product_id: string; product_name: string; quantity: number; subtotal: number }[]
}

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id, is_active, is_out_of_stock) values
      ('${GASEOSA}', 'Gaseosa', 1000.10, '${CATEGORIA}', true, false),
      ('${PAPAS}', 'Papas', 500, '${CATEGORIA}', true, false),
      ('${AGOTADO}', 'Agotado', 500, '${CATEGORIA}', true, true),
      ('${PAUSADO}', 'Pausado', 500, '${CATEGORIA}', false, false),
      ('${SIN_PRECIO}', 'Sin precio', null, '${CATEGORIA}', true, false);
    insert into store_config (store_name, address, whatsapp_number)
      values ('Local', 'Calle 1', '5491100000000');
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`delete from orders; delete from customers; update store_config set ${CONFIG}`)
)

afterAll(() => db?.close())

function item(product_id: string, quantity = 1) {
  return { product_id, product_name: 'Nombre del carrito', quantity, unit_price: 1, subtotal: 1 }
}

function pedido(cambios: Record<string, unknown> = {}) {
  return {
    modality: 'pickup',
    customer_name: 'Cliente',
    customer_phone: TELEFONO,
    items: [item(GASEOSA, 3), item(PAPAS)],
    total: 1,
    is_adult: true,
    ...cambios,
  }
}

async function reservar(cambios: Record<string, unknown> = {}, rol: Rol = 'service_role') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: Respuesta }>('select public.create_order($1::jsonb) as r', [
      JSON.stringify(pedido(cambios)),
    ])
  )
  return rows[0].r
}

async function filas(tabla: string) {
  const { rows } = await db.query<Record<string, unknown>>(`select * from ${tabla}`)
  return rows
}

async function nadaGuardado() {
  expect(await filas('orders')).toEqual([])
  expect(await filas('order_items')).toEqual([])
  expect(await filas('customers')).toEqual([])
}

describe('una reserva válida', () => {
  it('usa los precios de la base y devuelve los productos en el orden del carrito', async () => {
    const respuesta = await reservar()
    expect(respuesta).toEqual({
      order_id: expect.any(String),
      public_token: expect.any(String),
      order_number: expect.any(Number),
      total: 3500.3,
      delivery_cost: 0,
      payment_method: 'on_site',
      payment_expires_at: null,
      items: [
        { product_id: GASEOSA, product_name: 'Gaseosa', quantity: 3, subtotal: 3000.3 },
        { product_id: PAPAS, product_name: 'Papas', quantity: 1, subtotal: 500 },
      ],
    })

    const [reserva] = await filas('orders')
    expect(reserva).toMatchObject({
      id: respuesta.order_id,
      public_token: respuesta.public_token,
      status: 'pending',
      total: '3500.30',
      delivery_cost: null,
      customer_phone: TELEFONO,
      confirmed_at: null,
      attempt_key: null,
    })
    const items = await filas('order_items')
    expect(items.map((i) => [i.order_id, i.unit_price, i.subtotal])).toEqual([
      [respuesta.order_id, '1000.10', '3000.30'],
      [respuesta.order_id, '500.00', '500.00'],
    ])
  })

  it('en delivery suma el envío una sola vez', async () => {
    const respuesta = await reservar({ modality: 'delivery', customer_address: 'Calle 1' })
    expect(respuesta).toMatchObject({ total: 4200.3, delivery_cost: 700 })
    expect((await filas('orders'))[0]).toMatchObject({ total: '4200.30', delivery_cost: '700.00' })
  })
})

describe('clave de intento', () => {
  it('un reintento devuelve la misma reserva y no guarda nada más', async () => {
    const envio = { modality: 'delivery', customer_address: 'Calle 1', attempt_key: CLAVE }
    const primera = await reservar(envio)
    expect(await reservar(envio)).toEqual(primera)
    expect(await filas('orders')).toHaveLength(1)
    expect(await filas('order_items')).toHaveLength(2)
    expect((await filas('customers'))[0].total_orders).toBe(1)
  })

  it('devuelve la reserva aunque el local haya cerrado en el medio', async () => {
    const primera = await reservar({ attempt_key: CLAVE })
    await db.exec('update store_config set is_app_active = false')
    expect((await reservar({ attempt_key: CLAVE })).order_id).toBe(primera.order_id)
  })

  it('con otro teléfono no muestra la reserva ajena', async () => {
    await reservar({ attempt_key: CLAVE })
    await expect(reservar({ attempt_key: CLAVE, customer_phone: '5491199999999' })).rejects.toThrow(
      /Recargá la página/
    )
  })

  it('otra clave, o ninguna, crea otra reserva', async () => {
    await reservar({ attempt_key: CLAVE })
    await reservar({ attempt_key: OTRA_CLAVE })
    await reservar()
    expect(await filas('orders')).toHaveLength(3)
  })

  it('un intento rechazado no gasta la clave', async () => {
    await expect(reservar({ attempt_key: CLAVE, items: [item(AGOTADO)] })).rejects.toThrow()
    await reservar({ attempt_key: CLAVE })
    expect(await filas('orders')).toHaveLength(1)
  })
})

describe('rechazos: no queda nada guardado', () => {
  it.each([
    ['inexistente', INEXISTENTE, 'El producto "Nombre del carrito" ya no existe'],
    ['pausado', PAUSADO, 'El producto "Pausado" ya no está disponible'],
    ['agotado', AGOTADO, 'El producto "Agotado" está agotado'],
    ['sin precio', SIN_PRECIO, 'El producto "Sin precio" no tiene precio configurado'],
  ])('un producto %s entre otros válidos', async (_, id, mensaje) => {
    await expect(reservar({ items: [item(GASEOSA), item(id)] })).rejects.toMatchObject({
      message: mensaje,
      code: 'P0001',
    })
    await nadaGuardado()
  })

  it.each([[[]], [null], [undefined]])('sin productos (%j)', async (items) => {
    await expect(reservar({ items })).rejects.toThrow('La reserva no tiene productos')
    await nadaGuardado()
  })

  it('si falla el guardado de los ítems, tampoco queda la reserva', async () => {
    // La cantidad 0 recién la rechaza order_items, con la reserva ya insertada
    await expect(reservar({ items: [item(GASEOSA), item(PAPAS, 0)] })).rejects.toMatchObject({
      code: '23514',
    })
    await nadaGuardado()
  })

  it('sin teléfono', async () => {
    await expect(reservar({ customer_phone: null })).rejects.toThrow(/WhatsApp/)
    await nadaGuardado()
  })

  it.each([
    ['pausado', 'is_app_active = false'],
    [
      'fuera de horario',
      `business_hours_open = ((now() at time zone 'America/Argentina/Buenos_Aires') + interval '1 hour')::time,
       business_hours_close = ((now() at time zone 'America/Argentina/Buenos_Aires') + interval '2 hours')::time`,
    ],
  ])('local %s', async (_, cambio) => {
    await db.exec(`update store_config set ${cambio}`)
    await expect(reservar()).rejects.toThrow('El local no está tomando reservas en este momento')
    await nadaGuardado()
  })

  it('delivery apagado, sin afectar al retiro', async () => {
    await db.exec('update store_config set delivery_enabled = false')
    await expect(reservar({ modality: 'delivery', customer_address: 'Calle 1' })).rejects.toThrow(
      'El delivery no está disponible en este momento'
    )
    await nadaGuardado()
    await reservar()
  })

  it('mínimo de delivery, sin contar el envío', async () => {
    const envio = { modality: 'delivery', customer_address: 'Calle 1' }
    await expect(reservar({ ...envio, items: [item(PAPAS, 3)] })).rejects.toThrow(
      /^El monto mínimo para delivery es de \$1\.500,5$/
    )
    await db.exec('update store_config set delivery_minimum_order = 12000')
    await expect(reservar(envio)).rejects.toThrow(/es de \$12\.000$/)
    await nadaGuardado()
    await db.exec('update store_config set delivery_minimum_order = 1500')
    await reservar({ ...envio, items: [item(PAPAS, 3)] })
  })
})

describe('límite por teléfono', () => {
  it('la cuarta en 10 minutos se rechaza; otro teléfono puede', async () => {
    for (let i = 0; i < 3; i++) await reservar()
    await expect(reservar()).rejects.toThrow(/varias reservas seguidas/)
    await reservar({ customer_phone: '5491199999999' })
    expect(await filas('orders')).toHaveLength(4)
  })

  it('un reintento con la misma clave pasa igual', async () => {
    const primera = await reservar({ attempt_key: CLAVE })
    for (let i = 0; i < 2; i++) await reservar()
    expect((await reservar({ attempt_key: CLAVE })).order_id).toBe(primera.order_id)
  })

  it('pasados los 10 minutos se puede de nuevo', async () => {
    for (let i = 0; i < 3; i++) await reservar()
    await db.exec(`update orders set created_at = now() - interval '11 minutes'`)
    await reservar()
  })
})

describe('cliente', () => {
  it('da de alta al cliente nuevo', async () => {
    await reservar({ modality: 'delivery', customer_address: 'Calle 1' })
    expect((await filas('customers'))[0]).toMatchObject({
      phone: TELEFONO,
      name: 'Cliente',
      last_address: 'Calle 1',
      address_history: ['Calle 1'],
      total_orders: 1,
      last_modality: 'delivery',
      marketing_consent: false,
      marketing_consent_at: null,
    })
  })

  it('al que ya estaba no le pisa el nombre, la dirección ni el consentimiento', async () => {
    const envio = { modality: 'delivery', marketing_consent: true }
    await reservar({ ...envio, customer_address: 'Calle 1' })
    const [antes] = await filas('customers')
    await reservar({ modality: 'delivery', customer_address: 'Calle 2', customer_name: 'Otro' })
    await reservar()

    const clientes = await filas('customers')
    expect(clientes).toHaveLength(1)
    expect(clientes[0]).toMatchObject({
      name: 'Cliente',
      last_address: 'Calle 2',
      address_history: ['Calle 1', 'Calle 2'],
      total_orders: 3,
      last_modality: 'pickup',
      marketing_consent: true,
      marketing_consent_at: antes.marketing_consent_at,
    })
  })

  it('no repite una dirección ya usada', async () => {
    const envio = { modality: 'delivery', customer_address: 'Calle 1' }
    await reservar(envio)
    await reservar(envio)
    expect((await filas('customers'))[0].address_history).toEqual(['Calle 1'])
  })
})

describe('horarios', () => {
  it.each([
    ['10:00', '23:00', '10:00', true],
    ['10:00', '23:00', '22:59:59', true],
    ['10:00', '23:00', '23:00', false],
    ['10:00', '23:00', '09:59', false],
    ['22:00', '01:00', '23:30', true],
    ['22:00', '01:00', '00:59', true],
    ['22:00', '01:00', '01:00', false],
    ['22:00', '01:00', '12:00', false],
    ['00:00', '00:00', '12:00', true],
  ])('de %s a %s, a las %s: %s', async (abre, cierra, hora, abierto) => {
    const { rows } = await db.query('select public.is_within_hours($1, $2, $3) as abierto', [
      abre,
      cierra,
      hora,
    ])
    expect(rows).toEqual([{ abierto }])
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'admin'] as const)('%s no puede ejecutarlas', async (rol) => {
    await expect(reservar({}, rol)).rejects.toThrow(/permission denied/)
    await expect(
      como(db, rol, (tx) => tx.query(`select public.is_within_hours('10:00', '11:00', '10:30')`))
    ).rejects.toThrow(/permission denied/)
    await nadaGuardado()
  })
})
