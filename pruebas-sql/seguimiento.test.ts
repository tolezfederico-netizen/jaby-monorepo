import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const RETIRO = '00000000-0000-0000-0000-0000000000b1'
const ENVIO = '00000000-0000-0000-0000-0000000000b2'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000b9'

let db: PGlite
let tokens: Record<string, string>

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Varios');
    insert into products (id, name, price, category_id) values
      ('00000000-0000-0000-0000-0000000000d1', 'Papas', 500, '00000000-0000-0000-0000-0000000000c1'),
      ('00000000-0000-0000-0000-0000000000d2', 'Gaseosa', 1000.10, '00000000-0000-0000-0000-0000000000c1');
    insert into orders (id, order_number, modality, customer_name, customer_phone, customer_address, notes, total, delivery_cost)
      values
      ('${RETIRO}', 1, 'pickup', 'PRIVADO nombre', '5491123456789', null, 'PRIVADO nota', 500, null),
      ('${ENVIO}', 2, 'delivery', 'PRIVADO nombre', '5491123456789', 'PRIVADO domicilio', 'PRIVADO nota', 3700.2, 700);
    insert into order_items (order_id, product_id, product_name, quantity, unit_price, subtotal) values
      ('${RETIRO}', '00000000-0000-0000-0000-0000000000d1', 'Papas', 1, 500, 500),
      ('${ENVIO}', '00000000-0000-0000-0000-0000000000d1', 'Papas', 2, 500, 1000),
      ('${ENVIO}', '00000000-0000-0000-0000-0000000000d2', 'Gaseosa', 2, 1000.10, 2000.2);
  `)

  const { rows } = await db.query<{ id: string; public_token: string }>(
    'select id, public_token from orders'
  )
  tokens = Object.fromEntries(rows.map((fila) => [fila.id, fila.public_token]))
}, 60_000)

afterAll(() => db?.close())

async function seguir(id: string | null, token: string | null, rol: Rol = 'anon') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: Record<string, unknown> | null }>(
      'select public.get_order_tracking($1, $2) as r',
      [id, token]
    )
  )
  return rows[0].r
}

describe('seguimiento de la reserva', () => {
  it('cada reserva tiene un código distinto', () => {
    expect(tokens[RETIRO]).toMatch(/^[0-9a-f-]{36}$/)
    expect(tokens[RETIRO]).not.toBe(tokens[ENVIO])
  })

  it.each(['anon', 'authenticated', 'admin'] as const)(
    '%s, con el código, ve la reserva y ningún dato personal',
    async (rol) => {
      const reserva = await seguir(ENVIO, tokens[ENVIO], rol)
      // toEqual y no toMatchObject: un campo de más tiene que romper la prueba
      expect(reserva).toEqual({
        order_number: 2,
        status: 'pending',
        modality: 'delivery',
        total: 3700.2,
        delivery_cost: 700,
        created_at: expect.any(String),
        confirmed_at: null,
        in_progress_at: null,
        completed_at: null,
        cancelled_at: null,
        payment_method: 'on_site',
        payment_status: 'not_applicable',
        payment_expires_at: null,
        items: [
          { product_name: 'Gaseosa', quantity: 2, subtotal: 2000.2 },
          { product_name: 'Papas', quantity: 2, subtotal: 1000 },
        ],
      })
      expect(JSON.stringify(reserva)).not.toMatch(/PRIVADO|549/)
    }
  )

  it('en un retiro el envío es 0', async () => {
    expect(await seguir(RETIRO, tokens[RETIRO])).toMatchObject({ total: 500, delivery_cost: 0 })
  })

  it('sin el código de esa reserva no devuelve nada', async () => {
    expect(await seguir(ENVIO, tokens[RETIRO])).toBeNull()
    expect(await seguir(ENVIO, INEXISTENTE)).toBeNull()
    expect(await seguir(ENVIO, null)).toBeNull()
    expect(await seguir(null, tokens[ENVIO])).toBeNull()
    expect(await seguir(INEXISTENTE, tokens[ENVIO])).toBeNull()
  })

  it('muestra el estado y la fecha del último paso', async () => {
    await como(db, 'admin', (tx) =>
      tx.query(`update orders set status = 'confirmed' where id = $1`, [RETIRO])
    )
    expect(await seguir(RETIRO, tokens[RETIRO])).toMatchObject({
      status: 'confirmed',
      confirmed_at: expect.any(String),
    })
  })

  it('la tabla sigue cerrada: anon no llega a los códigos', async () => {
    const { rows } = await como(db, 'anon', (tx) => tx.query('select public_token from orders'))
    expect(rows).toEqual([])
  })
})
