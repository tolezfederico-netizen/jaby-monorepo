import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, SIEMPRE_ABIERTO, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const PAPAS = '00000000-0000-0000-0000-0000000000d2'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000d9'
const TELEFONO = '5491123456789'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id) values
      ('${GASEOSA}', 'Gaseosa', 1000, '${CATEGORIA}'),
      ('${PAPAS}', 'Papas', 500, '${CATEGORIA}');
    insert into store_config (
      store_name, address, whatsapp_number, business_schedule, mercadopago_enabled
    ) values ('Local', 'Calle 1', '5491100000000', '${SIEMPRE_ABIERTO}', true);
  `)
}, 60_000)

// Gaseosa con 5 unidades y papas con 10
beforeEach(() =>
  db.exec(`
    delete from stock_movements; delete from payment_events; delete from orders;
    delete from customers;
    update products set stock = 5 where id = '${GASEOSA}';
    update products set stock = 10 where id = '${PAPAS}';
  `)
)

afterAll(() => db?.close())

async function reservar(cambios: Record<string, unknown> = {}) {
  const pedido = {
    modality: 'pickup',
    customer_name: 'Cliente',
    customer_phone: TELEFONO,
    is_adult: true,
    items: [
      { product_id: GASEOSA, product_name: 'X', quantity: 2 },
      { product_id: PAPAS, product_name: 'X', quantity: 3 },
    ],
    ...cambios,
  }
  const { rows } = await como(db, 'service_role', (tx) =>
    tx.query<{ r: { order_id: string } }>('select public.create_order($1::jsonb) as r', [
      JSON.stringify(pedido),
    ])
  )
  return rows[0].r.order_id
}

const ejecutar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))

async function pasar(...estados: string[]) {
  for (const estado of estados) await ejecutar('admin', `update orders set status = '${estado}'`)
}

async function deshacer(id: string, esperado: string, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ s: string }>('select undo_order_status($1, $2) as s', [id, esperado])
  )
  return rows[0].s
}

const pagar = (id: string, pago: string, estado = 'approved', monto = 3500) =>
  como(db, 'service_role', (tx) =>
    tx.query('select register_payment($1, $2, $3, $4)', [id, pago, estado, monto])
  )

async function leer() {
  const { rows } = await db.query<Record<string, unknown>>(
    `select status, is_archived, confirmed_at, in_progress_at, completed_at, cancelled_at from orders`
  )
  return rows[0]
}

async function stock() {
  const { rows } = await db.query<{ stock: number | null }>(
    'select stock from products order by id'
  )
  return rows.map((row) => row.stock)
}

describe('vuelve al paso anterior', () => {
  it('desde el final hasta el principio, borrando solo la fecha de cada paso', async () => {
    const id = await reservar()
    await pasar('confirmed', 'in_progress', 'completed')
    const antes = await leer()

    expect(await deshacer(id, 'completed')).toBe('in_progress')
    expect(await leer()).toEqual({ ...antes, status: 'in_progress', completed_at: null })

    expect(await deshacer(id, 'in_progress')).toBe('confirmed')
    expect(await leer()).toMatchObject({
      status: 'confirmed',
      confirmed_at: antes.confirmed_at,
      in_progress_at: null,
    })

    expect(await deshacer(id, 'confirmed')).toBe('pending')
    expect(await leer()).toMatchObject({ status: 'pending', confirmed_at: null })
    expect(await stock()).toEqual([3, 7])
  })

  it.each([
    ['pending', []],
    ['confirmed', ['confirmed']],
    ['in_progress', ['confirmed', 'in_progress']],
  ])('una cancelada vuelve a %s, que es donde estaba', async (previo, pasos) => {
    const id = await reservar()
    await pasar(...pasos)
    const antes = await leer()
    await pasar('cancelled')
    expect(await deshacer(id, 'cancelled')).toBe(previo)
    expect(await leer()).toEqual(antes)
  })

  it('después de deshacer se puede avanzar, con fecha nueva', async () => {
    const id = await reservar()
    await pasar('confirmed', 'in_progress', 'completed')
    const antes = await leer()
    await deshacer(id, 'completed')
    await pasar('completed')
    expect((await leer()).completed_at).not.toEqual(antes.completed_at)
    expect((await leer()).completed_at).toEqual(expect.any(Date))
  })

  it('la saca de archivadas', async () => {
    const id = await reservar()
    await pasar('cancelled')
    await ejecutar('admin', 'update orders set is_archived = true')
    await deshacer(id, 'cancelled')
    expect(await leer()).toMatchObject({ status: 'pending', is_archived: false })
  })

  it('una completada que se deshace sale de los reportes', async () => {
    const id = await reservar()
    await pasar('confirmed', 'in_progress', 'completed')
    const reporte = async () =>
      JSON.stringify(
        (await ejecutar('admin', `select sales_report(current_date - 2, current_date + 2) as r`))
          .rows
      )
    expect(await reporte()).toContain('Gaseosa')
    await deshacer(id, 'completed')
    expect(await reporte()).not.toContain('Gaseosa')
  })
})

describe('stock al deshacer una cancelación', () => {
  it('se descuenta otra vez y queda anotado en la reserva', async () => {
    const id = await reservar()
    await pasar('cancelled')
    expect(await stock()).toEqual([5, 10])
    await deshacer(id, 'cancelled')
    expect(await stock()).toEqual([3, 7])
    const { rows } = await db.query(
      `select product_id, delta, stock from stock_movements
       where reason = 'reopening' and order_id = '${id}' order by product_id`
    )
    expect(rows).toEqual([
      { product_id: GASEOSA, delta: -2, stock: 3 },
      { product_id: PAPAS, delta: -3, stock: 7 },
    ])
  })

  it('cancelar y deshacer varias veces no suma ni resta de más', async () => {
    const id = await reservar()
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await pasar('cancelled')
      expect(await stock()).toEqual([5, 10])
      await deshacer(id, 'cancelled')
      expect(await stock()).toEqual([3, 7])
    }
  })

  it('si uno no alcanza no cambia nada, y dice cuál', async () => {
    const id = await reservar()
    await pasar('cancelled')
    // Papas va después de Gaseosa: la que sí alcanzaba tampoco se descuenta
    await db.exec(`update products set stock = 1 where id = '${PAPAS}'`)
    await expect(deshacer(id, 'cancelled')).rejects.toThrow(
      'No alcanza el stock de "Papas": la reserva lleva 3 y quedan 1.'
    )
    expect(await stock()).toEqual([5, 1])
    expect((await leer()).status).toBe('cancelled')
    expect(
      (await db.query(`select 1 from stock_movements where reason = 'reopening'`)).rows
    ).toEqual([])
  })

  it('no descuenta lo que se dejó de controlar', async () => {
    const id = await reservar()
    await pasar('cancelled')
    await db.exec(`update products set stock = null where id = '${GASEOSA}'`)
    await deshacer(id, 'cancelled')
    expect(await stock()).toEqual([null, 7])
  })

  it('no descuenta lo que la reserva nunca había descontado', async () => {
    await db.exec(`update products set stock = null where id = '${GASEOSA}'`)
    const id = await reservar()
    await db.exec(`update products set stock = 8 where id = '${GASEOSA}'`)
    await pasar('cancelled')
    await deshacer(id, 'cancelled')
    expect(await stock()).toEqual([8, 7])
  })
})

describe('no se puede deshacer', () => {
  it('sin un paso anterior', async () => {
    const id = await reservar()
    await expect(deshacer(id, 'pending')).rejects.toThrow(/no tiene un paso anterior/)
    const online = await reservar({ payment_method: 'mercadopago' })
    await expect(deshacer(online, 'pending_payment')).rejects.toThrow(/no tiene un paso anterior/)
  })

  it('si otro dispositivo ya la cambió: dos toques deshacen una sola vez', async () => {
    const id = await reservar()
    await pasar('confirmed', 'in_progress')
    await deshacer(id, 'in_progress')
    await expect(deshacer(id, 'in_progress')).rejects.toThrow(/cambió desde otro lugar/)
    expect((await leer()).status).toBe('confirmed')
  })

  it('si no existe', async () => {
    await expect(deshacer(INEXISTENTE, 'confirmed')).rejects.toThrow(/ya no existe/)
  })

  it('con los datos del cliente borrados', async () => {
    const id = await reservar()
    await pasar('cancelled')
    await ejecutar('admin', 'select anonymize_customer(id) from customers')
    await expect(deshacer(id, 'cancelled')).rejects.toThrow(/se eliminaron/)
    expect(await stock()).toEqual([5, 10])
  })
})

describe('con pago online', () => {
  const online = () => reservar({ payment_method: 'mercadopago' })

  it('una pagada vuelve atrás y sigue pagada', async () => {
    const id = await online()
    await pagar(id, 'p1')
    await pasar('confirmed')
    expect(await deshacer(id, 'confirmed')).toBe('pending')
    const { rows } = await db.query('select payment_status from orders')
    expect(rows).toEqual([{ payment_status: 'approved' }])
  })

  it('una que se canceló sin pagar no vuelve', async () => {
    const id = await online()
    await db.exec(`update orders set payment_expires_at = now() - interval '1 hour'`)
    await db.exec('select cancel_expired_payments()')
    await expect(deshacer(id, 'cancelled')).rejects.toThrow(/no se puede recuperar/)
    expect(await stock()).toEqual([5, 10])
  })

  it('una pagada que se canceló no vuelve, ni antes ni después de resolver el pago', async () => {
    const id = await online()
    await pagar(id, 'p1')
    await pasar('cancelled')
    await expect(deshacer(id, 'cancelled')).rejects.toThrow(/pago para revisar/)
    await db.exec('update payment_events set resolved_at = now()')
    await expect(deshacer(id, 'cancelled')).rejects.toThrow(/no se puede recuperar/)
  })

  it('con el pago devuelto o uno repetido sin resolver, tampoco', async () => {
    const id = await online()
    await pagar(id, 'p1')
    await pasar('confirmed')
    await pagar(id, 'p2')
    await expect(deshacer(id, 'confirmed')).rejects.toThrow(/pago para revisar/)
    await pagar(id, 'p1', 'refunded')
    await expect(deshacer(id, 'confirmed')).rejects.toThrow(/se devolvió/)
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'service_role'] as const)('%s no deshace', async (rol) => {
    const id = await reservar()
    await pasar('confirmed')
    await expect(deshacer(id, 'confirmed', rol)).rejects.toThrow(/permission denied|administrador/)
    expect((await leer()).status).toBe('confirmed')
  })

  it.each(['admin', 'service_role'] as const)(
    '%s no vuelve atrás con un UPDATE, ni poniendo la marca a mano',
    async (rol) => {
      const id = await reservar()
      await pasar('confirmed')
      await expect(
        como(db, rol, async (tx) => {
          await tx.query(`select set_config('app.undo_order', $1, true)`, [id])
          await tx.query(`update orders set status = 'pending'`)
        })
      ).rejects.toThrow(/Paso de reserva inválido/)
    }
  )

  it('la marca no queda puesta después de deshacer', async () => {
    const id = await reservar()
    await pasar('confirmed', 'in_progress')
    await expect(
      db.transaction(async (tx) => {
        await tx.query(
          `select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad"}', true)`
        )
        await tx.query(`select undo_order_status($1, 'in_progress')`, [id])
        await tx.query(`update orders set status = 'pending'`)
      })
    ).rejects.toThrow(/Paso de reserva inválido/)
  })
})
