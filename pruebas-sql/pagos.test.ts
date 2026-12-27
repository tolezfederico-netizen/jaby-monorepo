import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildNotice } from '../supabase/functions/notify-new-order/message'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const REGALO = '00000000-0000-0000-0000-0000000000d2'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000d9'
const CLAVE = '00000000-0000-4000-8000-0000000000e1'
const TELEFONO = '5491123456789'
const TOTAL = 3000.3

const CONFIG = `
is_app_active = true, business_hours_open = '00:00', business_hours_close = '00:00',
delivery_enabled = true, delivery_hours_open = '00:00', delivery_hours_close = '00:00',
delivery_cost = 700, delivery_minimum_order = 0, show_prices = true,
mercadopago_enabled = true, mercadopago_delivery_enabled = true
`

interface Respuesta {
  order_id: string
  public_token: string
  total: number
  payment_method: string
  payment_expires_at: string | null
}

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id) values
      ('${GASEOSA}', 'Gaseosa', 1000.10, '${CATEGORIA}'),
      ('${REGALO}', 'Regalo', 0, '${CATEGORIA}');
    insert into store_config (store_name, address, whatsapp_number)
      values ('Local', 'Calle 1', '5491100000000');
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from payment_events; delete from orders; delete from customers;
    update store_config set ${CONFIG};
  `)
)

afterAll(() => db?.close())

async function reservar(cambios: Record<string, unknown> = {}) {
  const pedido = {
    modality: 'pickup',
    customer_name: 'Cliente',
    customer_phone: TELEFONO,
    items: [{ product_id: GASEOSA, product_name: 'Gaseosa', quantity: 3 }],
    payment_method: 'mercadopago',
    is_adult: true,
    ...cambios,
  }
  const { rows } = await como(db, 'service_role', (tx) =>
    tx.query<{ r: Respuesta }>('select public.create_order($1::jsonb) as r', [
      JSON.stringify(pedido),
    ])
  )
  return rows[0].r
}

/** Lo que hará el webhook después de consultar el pago. */
async function informar(
  id: string,
  pago: string,
  estado: string,
  monto: number = TOTAL,
  rol: Rol = 'service_role'
) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: string }>('select public.register_payment($1, $2, $3, $4) as r', [
      id,
      pago,
      estado,
      monto,
    ])
  )
  return rows[0].r
}

async function filas(sql: string) {
  return (await db.query<Record<string, unknown>>(sql)).rows
}

const leer = async () => (await filas('select * from orders'))[0]
const cliente = async () => (await filas('select * from customers'))[0]
const paraRevisar = async () =>
  (await filas('select payment_id, reason from payments_to_review order by payment_id')).map(
    (fila) => [fila.payment_id, fila.reason]
  )

/** Corre el reloj de la reserva hacia atrás y pasa la tarea de cada minuto. */
async function pasarMinutos(minutos: number) {
  await db.query(`update orders set payment_expires_at = payment_expires_at - $1::interval`, [
    `${minutos} minutes`,
  ])
  await db.exec('select public.cancel_expired_payments()')
}

function comoAdmin(sql: string) {
  return como(db, 'admin', (tx) => tx.query<Record<string, unknown>>(sql))
}

describe('reservar con pago online', () => {
  it('queda esperando el pago, con 15 minutos', async () => {
    const respuesta = await reservar()
    expect(respuesta).toMatchObject({ total: TOTAL, payment_method: 'mercadopago' })
    const minutos = (new Date(respuesta.payment_expires_at!).getTime() - Date.now()) / 60_000
    expect(minutos).toBeGreaterThan(14)
    expect(minutos).toBeLessThanOrEqual(15.1)
    expect(await leer()).toMatchObject({
      status: 'pending_payment',
      payment_method: 'mercadopago',
      payment_status: 'pending',
      paid_at: null,
      mp_payment_id: null,
    })
  })

  it('viene apagado: una instalación nueva no lo ofrece', async () => {
    expect(
      await filas(
        `select column_default as d from information_schema.columns
         where table_name = 'store_config' and column_name like 'mercadopago%'`
      )
    ).toEqual([{ d: 'false' }, { d: 'false' }])
  })

  it.each([
    ['apagado', 'mercadopago_enabled = false', {}, /no está disponible/],
    ['con precios ocultos', 'show_prices = false', {}, /no está disponible/],
    [
      'en delivery sin su interruptor',
      'mercadopago_delivery_enabled = false',
      { modality: 'delivery', customer_address: 'Calle 1' },
      /se paga al recibir/,
    ],
    [
      'con total 0',
      'show_prices = true',
      { items: [{ product_id: REGALO, product_name: 'Regalo', quantity: 1 }] },
      /no se puede pagar online/,
    ],
    ['con otra forma de pago', 'show_prices = true', { payment_method: 'x' }, /no es válida/],
  ])('%s se rechaza y no guarda nada', async (_caso, config, cambios, mensaje) => {
    await db.exec(`update store_config set ${config}`)
    await expect(reservar(cambios)).rejects.toThrow(mensaje)
    expect(await filas('select * from orders')).toEqual([])
    expect(await filas('select * from customers')).toEqual([])
  })

  it('el delivery online incluye el envío, y el retiro no depende de su interruptor', async () => {
    const envio = await reservar({ modality: 'delivery', customer_address: 'Calle 1' })
    expect(envio.total).toBe(TOTAL + 700)
    await db.exec('update store_config set mercadopago_delivery_enabled = false')
    expect((await reservar()).payment_method).toBe('mercadopago')
  })

  it('el mismo intento devuelve la misma reserva; con otra forma de pago, no', async () => {
    const primera = await reservar({ attempt_key: CLAVE })
    const repetida = await reservar({ attempt_key: CLAVE })
    expect(repetida.order_id).toBe(primera.order_id)
    expect(new Date(repetida.payment_expires_at!)).toEqual(new Date(primera.payment_expires_at!))
    await expect(reservar({ attempt_key: CLAVE, payment_method: 'on_site' })).rejects.toThrow(
      /Recargá la página/
    )
  })

  it('si esa reserva venció, el mismo intento avisa que hay que hacerla de nuevo', async () => {
    await reservar({ attempt_key: CLAVE })
    await pasarMinutos(21)
    await expect(reservar({ attempt_key: CLAVE })).rejects.toThrow(/se canceló/)
  })
})

describe('el cliente', () => {
  it('suma la reserva recién al pagar', async () => {
    const { order_id } = await reservar({ marketing_consent: true })
    expect(await cliente()).toMatchObject({ total_orders: 0, marketing_consent: true })
    await informar(order_id, '1', 'approved')
    await informar(order_id, '1', 'approved')
    expect((await cliente()).total_orders).toBe(1)
  })

  it('una reserva abandonada no cambia la cuenta', async () => {
    await reservar({ payment_method: 'on_site' })
    await reservar()
    await pasarMinutos(21)
    expect((await cliente()).total_orders).toBe(1)
  })
})

describe('registrar un pago', () => {
  it('aprobado: la reserva pasa a pendiente y queda pagada', async () => {
    const { order_id } = await reservar()
    expect(await informar(order_id, '1', 'approved')).toBe('approved')
    expect(await leer()).toMatchObject({
      status: 'pending',
      payment_status: 'approved',
      mp_payment_id: '1',
      paid_at: expect.any(Date),
      paid_amount: '3000.30',
      confirmed_at: null,
    })
    expect(await paraRevisar()).toEqual([])
  })

  it('el mismo aviso repetido no cambia nada, aunque la reserva haya avanzado', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    await comoAdmin(`update orders set status = 'confirmed'`)
    const antes = await leer()
    expect(await informar(order_id, '1', 'approved')).toBe('unchanged')
    expect(await leer()).toEqual(antes)
    expect(await filas('select * from payment_events')).toHaveLength(1)
  })

  it('rechazado: se puede volver a intentar', async () => {
    const { order_id } = await reservar()
    expect(await informar(order_id, '1', 'rejected')).toBe('rejected')
    expect(await informar(order_id, '2', 'cancelled')).toBe('rejected')
    expect(await leer()).toMatchObject({ status: 'pending_payment', payment_status: 'rejected' })
    expect(await informar(order_id, '3', 'approved')).toBe('approved')
    expect(await leer()).toMatchObject({ status: 'pending', mp_payment_id: '3' })
  })

  it('un rechazo que llega tarde no pisa el pago aprobado', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '2', 'approved')
    await informar(order_id, '1', 'rejected')
    expect((await leer()).payment_status).toBe('approved')
  })

  it('con otro monto no se da por pagada y queda para revisar', async () => {
    const { order_id } = await reservar()
    expect(await informar(order_id, '1', 'approved', 1)).toBe('amount_mismatch')
    expect(await leer()).toMatchObject({ status: 'pending_payment', payment_status: 'pending' })
    expect(await paraRevisar()).toEqual([['1', 'amount_mismatch']])
  })

  it('un segundo pago queda para revisar, y devolverlo no toca la reserva', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    expect(await informar(order_id, '2', 'approved')).toBe('extra')
    expect(await paraRevisar()).toEqual([['2', 'extra']])

    expect(await informar(order_id, '2', 'refunded')).toBe('refunded')
    expect(await leer()).toMatchObject({ payment_status: 'approved', mp_payment_id: '1' })
    expect(await paraRevisar()).toEqual([])
  })

  it.each(['refunded', 'charged_back'])('%s: la reserva queda reembolsada', async (estado) => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    expect(await informar(order_id, '1', estado)).toBe('refunded')
    // El estado de la reserva lo decide el dueño
    expect(await leer()).toMatchObject({ status: 'pending', payment_status: 'refunded' })
    // Un aviso viejo no la vuelve a dar por pagada
    expect(await informar(order_id, '1', 'approved')).toBe('unchanged')
    expect((await leer()).payment_status).toBe('refunded')
  })

  it('si la devolución llega antes que el aprobado, no queda pagada', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'refunded')
    expect(await informar(order_id, '1', 'approved')).toBe('unchanged')
    expect((await leer()).status).toBe('pending_payment')
  })

  it('un pago para una reserva que se paga en el local queda para revisar', async () => {
    const { order_id } = await reservar({ payment_method: 'on_site' })
    expect(await informar(order_id, '1', 'approved')).toBe('extra')
    expect(await leer()).toMatchObject({ status: 'pending', payment_status: 'not_applicable' })
  })

  it('ignora otros estados y reservas que no existen', async () => {
    const { order_id } = await reservar()
    for (const estado of ['pending', 'in_process', 'in_mediation', 'cualquiera']) {
      expect(await informar(order_id, '1', estado)).toBe('ignored')
    }
    expect(await informar(INEXISTENTE, '1', 'approved')).toBe('not_found')
    expect(await filas('select * from payment_events')).toEqual([])
  })
})

describe('vencimiento', () => {
  it('cancela a los 20 minutos, no antes', async () => {
    await reservar()
    await pasarMinutos(19)
    expect((await leer()).status).toBe('pending_payment')
    await pasarMinutos(2)
    expect(await leer()).toMatchObject({ status: 'cancelled', cancelled_at: expect.any(Date) })
  })

  it('no toca las pagadas ni las que se pagan en el local', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    await reservar({ payment_method: 'on_site' })
    await pasarMinutos(500)
    expect(await filas('select distinct status from orders')).toEqual([{ status: 'pending' }])
  })

  it('un pago dentro del margen todavía entra', async () => {
    const { order_id } = await reservar()
    await pasarMinutos(18)
    expect(await informar(order_id, '1', 'approved')).toBe('approved')
  })

  it('un pago tardío no revive la reserva: queda para revisar hasta que se devuelve', async () => {
    const { order_id } = await reservar()
    await pasarMinutos(21)
    expect(await informar(order_id, '1', 'approved')).toBe('late')
    expect(await leer()).toMatchObject({ status: 'cancelled', payment_status: 'in_review' })
    expect((await cliente()).total_orders).toBe(0)
    expect(await paraRevisar()).toEqual([['1', 'late']])

    await informar(order_id, '1', 'refunded')
    expect((await leer()).payment_status).toBe('refunded')
    expect(await paraRevisar()).toEqual([])
  })
})

describe('el administrador', () => {
  it('no da por pagada una reserva, ni toca los datos del pago', async () => {
    await reservar()
    await expect(comoAdmin(`update orders set status = 'pending'`)).rejects.toThrow(
      /Paso de reserva inválido/
    )
    for (const cambio of [
      `payment_status = 'approved'`,
      `payment_method = 'on_site'`,
      'payment_expires_at = null',
      'paid_at = now()',
      'paid_amount = 1',
      `mp_payment_id = '1'`,
    ]) {
      await expect(comoAdmin(`update orders set ${cambio}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('si cancela una reserva pagada, queda para revisar; la puede marcar como resuelta', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    await comoAdmin(`update orders set status = 'cancelled'`)
    expect((await comoAdmin('select payment_id, reason from payments_to_review')).rows).toEqual([
      { payment_id: '1', reason: 'cancelled' },
    ])
    await comoAdmin(`update payment_events set resolved_at = now()`)
    expect(await paraRevisar()).toEqual([])
    await expect(comoAdmin('update payment_events set amount = 0')).rejects.toThrow(
      /permission denied/
    )
  })

  it('no elimina una reserva con un pago registrado; una abandonada sí', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved')
    await comoAdmin(`update orders set status = 'cancelled'`)
    await informar(order_id, '1', 'refunded')
    await expect(comoAdmin('delete from orders')).rejects.toThrow(/tiene un pago registrado/)

    const abandonada = await reservar()
    await informar(abandonada.order_id, '2', 'rejected')
    await pasarMinutos(21)
    const { affectedRows } = await comoAdmin(
      `delete from orders where id = '${abandonada.order_id}'`
    )
    expect(affectedRows).toBe(1)
  })

  it('no elimina a un cliente que está pagando ni a uno con plata para devolver', async () => {
    const eliminar = async () =>
      comoAdmin(`select public.anonymize_customer('${(await cliente()).id}')`)
    const { order_id } = await reservar()
    await expect(eliminar()).rejects.toThrow(/reservas en curso/)
    await pasarMinutos(21)
    await informar(order_id, '1', 'approved')
    await expect(eliminar()).rejects.toThrow(/pagos sin resolver: #\d{4}\./)
    await informar(order_id, '1', 'refunded')
    await eliminar()
    expect(await leer()).toMatchObject({ customer_phone: null, payment_status: 'refunded' })
  })

  it('el cliente de una reserva abandonada se puede eliminar', async () => {
    await reservar()
    await pasarMinutos(21)
    await comoAdmin(`select public.anonymize_customer('${(await cliente()).id}')`)
    expect((await leer()).customer_name).toBe('Cliente eliminado')
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'admin'] as const)(
    '%s no registra pagos ni cancela vencidas',
    async (rol) => {
      const { order_id } = await reservar()
      await expect(informar(order_id, '1', 'approved', TOTAL, rol)).rejects.toThrow(
        /permission denied/
      )
      await expect(
        como(db, rol, (tx) => tx.query('select public.cancel_expired_payments()'))
      ).rejects.toThrow(/permission denied/)
    }
  )

  it('los pagos solo los ve un administrador', async () => {
    const { order_id } = await reservar()
    await informar(order_id, '1', 'approved', 1)
    for (const tabla of ['payment_events', 'payments_to_review']) {
      const contar = (rol: Rol) => como(db, rol, (tx) => tx.query(`select * from ${tabla}`))
      await expect(contar('anon')).rejects.toThrow(/permission denied/)
      expect((await contar('authenticated')).rows).toEqual([])
      expect((await contar('admin')).rows).toHaveLength(1)
    }
    for (const sql of [
      `insert into payment_events (payment_id, status, order_id, outcome)
         values ('9', 'approved', '${order_id}', 'approved')`,
      'delete from payment_events',
    ]) {
      await expect(comoAdmin(sql)).rejects.toThrow(/permission denied/)
    }
    const cambio = await como(db, 'authenticated', (tx) =>
      tx.query('update payment_events set resolved_at = now()')
    )
    expect(cambio.affectedRows).toBe(0)
  })
})

describe('seguimiento y aviso', () => {
  it('el enlace muestra el estado del pago, sin datos personales ni del pago', async () => {
    const { order_id, public_token } = await reservar()
    const seguir = async () => {
      const { rows } = await como(db, 'anon', (tx) =>
        tx.query<{ r: Record<string, unknown> }>('select get_order_tracking($1, $2) as r', [
          order_id,
          public_token,
        ])
      )
      return rows[0].r
    }
    expect(await seguir()).toMatchObject({
      status: 'pending_payment',
      payment_method: 'mercadopago',
      payment_status: 'pending',
      payment_expires_at: expect.any(String),
    })
    await informar(order_id, 'PAGO-1', 'approved')
    const pagada = await seguir()
    expect(pagada).toMatchObject({ status: 'pending', payment_status: 'approved' })
    expect(JSON.stringify(pagada)).not.toMatch(/Cliente|549|PAGO-1/)
  })

  it('se avisa al pagar, aunque el aviso de Mercado Pago llegue horas después', async () => {
    const tomar = async () =>
      (
        await como(db, 'service_role', (tx) =>
          tx.query('select public.claim_orders_to_notify() as id')
        )
      ).rows
    const { order_id } = await reservar()
    expect(await tomar()).toEqual([])
    await db.exec(`update orders set created_at = now() - interval '3 hours'`)
    await informar(order_id, '1', 'approved')
    expect(await tomar()).toEqual([{ id: order_id }])
  })

  it('el aviso dice que ya está pagada', () => {
    const reserva = { order_number: 7, total: 1000, modality: 'pickup', units: 1 }
    expect(buildNotice([{ ...reserva, paid: true }]).body).toBe(
      '#0007 · 1 producto · Retiro · Ya pagada'
    )
    expect(buildNotice([{ ...reserva, paid: false }]).body).toBe('#0007 · 1 producto · Retiro')
  })
})
