import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, SIEMPRE_ABIERTO, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const PAPAS = '00000000-0000-0000-0000-0000000000d2'
const CLAVE = '00000000-0000-4000-8000-0000000000e1'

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

// Gaseosa con 5 unidades; papas, sin control
beforeEach(() =>
  db.exec(`
    delete from stock_movements;
    delete from orders;
    update products set stock = null, is_out_of_stock = false, is_active = true;
    update products set stock = 5 where id = '${GASEOSA}';
  `)
)

afterAll(() => db?.close())

const item = (product_id: string, quantity: number) => ({ product_id, product_name: 'X', quantity })

async function reservar(items: unknown[], cambios: Record<string, unknown> = {}) {
  const pedido = {
    modality: 'pickup',
    customer_name: 'Cliente',
    customer_phone: '5491123456789',
    is_adult: true,
    items,
    ...cambios,
  }
  const { rows } = await como(db, 'service_role', (tx) =>
    tx.query<{ r: { order_id: string } }>('select public.create_order($1::jsonb) as r', [
      JSON.stringify(pedido),
    ])
  )
  return rows[0].r.order_id
}

async function stockDe(id: string) {
  const { rows } = await db.query<{ stock: number | null }>(
    'select stock from products where id = $1',
    [id]
  )
  return rows[0].stock
}

async function movimientos() {
  const { rows } = await db.query<Record<string, unknown>>(
    'select product_id, delta, stock, reason, order_id from stock_movements order by created_at, delta'
  )
  return rows
}

const ejecutar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))
const cancelar = () => ejecutar('admin', `update orders set status = 'cancelled'`)

async function ajustar(delta: number, motivo = 'adjustment', rol: Rol = 'admin', id = GASEOSA) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>('select adjust_stock($1, $2, $3) as n', [id, delta, motivo])
  )
  return rows[0].n
}

async function fijar(stock: number | null, rol: Rol = 'admin', id = GASEOSA) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number | null }>('select set_stock($1, $2) as n', [id, stock])
  )
  return rows[0].n
}

describe('al reservar', () => {
  it('descuenta lo que se controla y deja igual lo que no', async () => {
    const order_id = await reservar([item(GASEOSA, 2), item(PAPAS, 10)])
    expect(await stockDe(GASEOSA)).toBe(3)
    expect(await stockDe(PAPAS)).toBeNull()
    expect(await movimientos()).toEqual([
      { product_id: GASEOSA, delta: -2, stock: 3, reason: 'order', order_id },
    ])
  })

  it('deja reservar la última unidad', async () => {
    await reservar([item(GASEOSA, 5)])
    expect(await stockDe(GASEOSA)).toBe(0)
  })

  it.each([
    [0, 1, 'El producto "Gaseosa" está agotado'],
    [1, 2, 'Queda 1 unidad de "Gaseosa". Cambiá la cantidad para seguir.'],
    [2, 3, 'Quedan 2 unidades de "Gaseosa". Cambiá la cantidad para seguir.'],
  ])('con %i en stock rechaza %i y no guarda nada', async (stock, cantidad, mensaje) => {
    await db.query('update products set stock = $1 where id = $2', [stock, GASEOSA])
    await expect(reservar([item(PAPAS, 1), item(GASEOSA, cantidad)])).rejects.toThrow(mensaje)
    expect(await stockDe(GASEOSA)).toBe(stock)
    expect((await db.query('select 1 from orders')).rows).toEqual([])
    expect(await movimientos()).toEqual([])
  })

  it('suma las cantidades de un producto repetido', async () => {
    await expect(reservar([item(GASEOSA, 3), item(GASEOSA, 3)])).rejects.toThrow(/Quedan 5/)
    await reservar([item(GASEOSA, 3), item(GASEOSA, 2)])
    expect(await stockDe(GASEOSA)).toBe(0)
  })

  it('un reintento no descuenta de nuevo, aunque ya no quede', async () => {
    const primera = await reservar([item(GASEOSA, 5)], { attempt_key: CLAVE })
    expect(await reservar([item(GASEOSA, 5)], { attempt_key: CLAVE })).toBe(primera)
    expect(await stockDe(GASEOSA)).toBe(0)
  })
})

describe('al cancelar', () => {
  it('devuelve lo descontado', async () => {
    await reservar([item(GASEOSA, 2), item(PAPAS, 1)])
    await cancelar()
    expect(await stockDe(GASEOSA)).toBe(5)
    expect(await stockDe(PAPAS)).toBeNull()
    expect((await movimientos()).map((m) => [m.delta, m.stock, m.reason])).toEqual([
      [-2, 3, 'order'],
      [2, 5, 'cancellation'],
    ])
  })

  it('no toca el stock al avanzar la reserva', async () => {
    await reservar([item(GASEOSA, 2)])
    for (const estado of ['confirmed', 'in_progress', 'completed']) {
      await ejecutar('admin', `update orders set status = '${estado}'`)
    }
    expect(await stockDe(GASEOSA)).toBe(3)
  })

  it('devuelve al vencer un pago online', async () => {
    await reservar([item(GASEOSA, 2)], { payment_method: 'mercadopago' })
    expect(await stockDe(GASEOSA)).toBe(3)
    await db.exec(`update orders set payment_expires_at = now() - interval '1 hour'`)
    await db.exec('select public.cancel_expired_payments()')
    expect(await stockDe(GASEOSA)).toBe(5)
  })

  it('no devuelve de más si el control empezó después de la reserva', async () => {
    await reservar([item(PAPAS, 3)])
    await fijar(10, 'admin', PAPAS)
    await cancelar()
    expect(await stockDe(PAPAS)).toBe(10)
  })

  it('no vuelve a controlar un producto que se dejó de controlar', async () => {
    await reservar([item(GASEOSA, 2)])
    await fijar(null)
    await cancelar()
    expect(await stockDe(GASEOSA)).toBeNull()
  })

  it('se puede cancelar aunque el stock ya esté en el tope', async () => {
    await reservar([item(GASEOSA, 2)])
    await fijar(99999)
    await cancelar()
    expect(await stockDe(GASEOSA)).toBe(99999)
  })
})

describe('desde el admin', () => {
  it('suma, vende en mostrador y fija', async () => {
    expect(await ajustar(3)).toBe(8)
    expect(await ajustar(-2, 'counter_sale')).toBe(6)
    expect(await fijar(20)).toBe(20)
    expect(await stockDe(GASEOSA)).toBe(20)
    expect((await movimientos()).map((m) => [m.delta, m.stock, m.reason])).toEqual([
      [3, 8, 'adjustment'],
      [-2, 6, 'counter_sale'],
      [14, 20, 'adjustment'],
    ])
  })

  it('empieza y deja de controlar', async () => {
    expect(await fijar(0, 'admin', PAPAS)).toBe(0)
    expect(await fijar(null, 'admin', PAPAS)).toBeNull()
    expect(await stockDe(PAPAS)).toBeNull()
  })

  it('fijar lo mismo no deja movimiento', async () => {
    await fijar(5)
    expect(await movimientos()).toEqual([])
  })

  it('rechaza cantidades imposibles', async () => {
    await expect(ajustar(-6)).rejects.toThrow('No alcanza: el stock es de 5')
    await expect(ajustar(0)).rejects.toThrow('La cantidad no es válida')
    await expect(ajustar(1, 'counter_sale')).rejects.toThrow('La cantidad no es válida')
    await expect(ajustar(1, 'order')).rejects.toThrow('El motivo no es válido')
    await expect(ajustar(99999)).rejects.toThrow(/hasta 99.999/)
    await expect(ajustar(1, 'adjustment', 'admin', PAPAS)).rejects.toThrow(/no tiene control/)
    await expect(fijar(-1)).rejects.toThrow(/de 0 a 99.999/)
    await expect(fijar(100000)).rejects.toThrow(/de 0 a 99.999/)
    await expect(fijar(1, 'admin', CATEGORIA)).rejects.toThrow('El producto ya no existe')
    expect(await stockDe(GASEOSA)).toBe(5)
  })

  it('no escribe el stock directo, pero edita el resto del producto', async () => {
    const mensaje = /adjust_stock o set_stock/
    await expect(ejecutar('admin', 'update products set stock = 9')).rejects.toThrow(mensaje)
    await expect(ejecutar('admin', 'update products set stock = null')).rejects.toThrow(mensaje)
    await expect(
      ejecutar(
        'admin',
        `insert into products (name, category_id, stock) values ('Otro', '${CATEGORIA}', 1)`
      )
    ).rejects.toThrow(mensaje)
    await ejecutar('admin', `update products set price = 1200 where id = '${GASEOSA}'`)
    expect(await stockDe(GASEOSA)).toBe(5)
  })

  it('limita el aviso de stock bajo de 1 a 99', async () => {
    for (const n of [0, 100]) {
      await expect(
        ejecutar('admin', `update store_config set low_stock_threshold = ${n}`)
      ).rejects.toThrow(/low_stock_threshold/)
    }
  })
})

describe('agotado desde', () => {
  const desde = async () =>
    (
      await db.query<{ d: Date | null }>(
        `select out_of_stock_since as d from products where id = '${GASEOSA}'`
      )
    ).rows[0].d

  it('cuenta desde que llega a 0 y se borra al reponer', async () => {
    expect(await desde()).toBeNull()
    await ajustar(-5)
    const fecha = await desde()
    expect(fecha).toEqual(expect.any(Date))
    // Marcarlo además a mano no reinicia la cuenta
    await ejecutar('admin', `update products set is_out_of_stock = true where id = '${GASEOSA}'`)
    expect(await desde()).toEqual(fecha)
    await ajustar(3)
    expect(await desde()).toEqual(fecha)
    await ejecutar('admin', `update products set is_out_of_stock = false where id = '${GASEOSA}'`)
    expect(await desde()).toBeNull()
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'service_role'] as const)(
    '%s no cambia el stock',
    async (rol) => {
      await expect(ajustar(1, 'adjustment', rol)).rejects.toThrow(/permission denied|administrador/)
      await expect(fijar(1, rol)).rejects.toThrow(/permission denied|administrador/)
      expect(await stockDe(GASEOSA)).toBe(5)
    }
  )

  it('los movimientos los lee solo el administrador, y nadie los escribe', async () => {
    await ajustar(1)
    const leer = async (rol: Rol) =>
      (await ejecutar(rol, 'select * from stock_movements')).rows.length
    expect(await leer('admin')).toBe(1)
    expect(await leer('authenticated')).toBe(0)
    await expect(leer('anon')).rejects.toThrow(/permission denied/)
    for (const sql of [
      `insert into stock_movements (product_id, delta, reason) values ('${GASEOSA}', 1, 'adjustment')`,
      'update stock_movements set delta = 0',
      'delete from stock_movements',
    ]) {
      await expect(ejecutar('admin', sql)).rejects.toThrow(/permission denied/)
    }
  })
})
