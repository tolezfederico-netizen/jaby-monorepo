import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, SIEMPRE_ABIERTO, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const PAPAS = '00000000-0000-0000-0000-0000000000d2'
const YERBA = '00000000-0000-0000-0000-0000000000d3'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000d9'
const CARGA = '00000000-0000-4000-8000-0000000000f1'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id, created_at) values
      ('${GASEOSA}', 'Gaseosa', 1000, '${CATEGORIA}', now() - interval '90 days'),
      ('${PAPAS}', 'Papas', 500, '${CATEGORIA}', now() - interval '90 days'),
      ('${YERBA}', 'Yerba', 800, '${CATEGORIA}', now() - interval '90 days');
    insert into store_config (store_name, address, whatsapp_number, business_schedule)
      values ('Local', 'Calle 1', '5491100000000', '${SIEMPRE_ABIERTO}');
  `)
}, 60_000)

// Gaseosa con 5, papas con 10 y yerba sin contar
beforeEach(() =>
  db.exec(`
    delete from stock_movements; delete from stock_loads; delete from orders;
    update products set stock = null, is_out_of_stock = false, deleted_at = null, is_active = true;
    update products set stock = 5 where id = '${GASEOSA}';
    update products set stock = 10 where id = '${PAPAS}';
  `)
)

afterAll(() => db?.close())

type Item = { id: string; quantity: unknown; seen?: number | null }

async function cargar(motivo: string, items: Item[], id = CARGA, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>('select save_stock_load($1, $2, $3::jsonb) as n', [
      id,
      motivo,
      JSON.stringify(items),
    ])
  )
  return rows[0].n
}

const deshacer = (id = CARGA, rol: Rol = 'admin') =>
  como(db, rol, (tx) => tx.query('select undo_stock_load($1)', [id]))

const ejecutar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))

async function reservar(product_id: string, quantity: number) {
  await como(db, 'service_role', (tx) =>
    tx.query('select create_order($1::jsonb)', [
      JSON.stringify({
        modality: 'pickup',
        customer_name: 'Cliente',
        customer_phone: '5491123456789',
        is_adult: true,
        items: [{ product_id, product_name: 'X', quantity }],
      }),
    ])
  )
}

/** Gaseosa, papas y yerba. */
async function stocks() {
  const { rows } = await db.query<{ stock: number | null }>(
    'select stock from products order by id'
  )
  return rows.map((fila) => fila.stock)
}

async function movimientos() {
  const { rows } = await db.query<{ delta: number; stock: number | null; reason: string }>(
    'select delta, stock, reason from stock_movements order by created_at, product_id'
  )
  return rows.map((m) => [m.delta, m.stock, m.reason])
}

async function marcada(id: string) {
  const { rows } = await db.query<{ si: boolean }>(
    'select is_out_of_stock as si from products where id = $1',
    [id]
  )
  return rows[0].si
}

describe('guardar una carga', () => {
  it('llegó mercadería: suma a varios y deja los movimientos', async () => {
    const n = await cargar('restock', [
      { id: GASEOSA, quantity: 12 },
      { id: PAPAS, quantity: 1 },
    ])
    expect(n).toBe(2)
    expect(await stocks()).toEqual([17, 11, null])
    expect(await movimientos()).toEqual([
      [12, 17, 'restock'],
      [1, 11, 'restock'],
    ])
  })

  it('un reintento con la misma clave no suma dos veces', async () => {
    const items = [{ id: GASEOSA, quantity: 12 }]
    await cargar('restock', items)
    expect(await cargar('restock', items)).toBe(1)
    expect(await stocks()).toEqual([17, 10, null])
  })

  it('una venta que supera lo que hay no guarda nada y dice cuál es', async () => {
    await expect(
      cargar('counter_sale', [
        { id: PAPAS, quantity: 2 },
        { id: GASEOSA, quantity: 6 },
      ])
    ).rejects.toThrow('De "Gaseosa" hay 5: no se guardó nada.')
    expect(await stocks()).toEqual([5, 10, null])
    expect(await movimientos()).toEqual([])
  })

  it('para sumar o vender primero hay que contarlo', async () => {
    for (const motivo of ['restock', 'counter_sale']) {
      await expect(cargar(motivo, [{ id: YERBA, quantity: 1 }])).rejects.toThrow(/primero contalo/)
    }
  })

  it('contar reemplaza, empieza la cuenta y no deja movimiento si coincide', async () => {
    await cargar('count', [
      { id: GASEOSA, quantity: 0, seen: 5 },
      { id: PAPAS, quantity: 10, seen: 10 },
      { id: YERBA, quantity: 7, seen: null },
    ])
    expect(await stocks()).toEqual([0, 10, 7])
    expect(await movimientos()).toEqual([
      [-5, 0, 'count'],
      [7, 7, 'count'],
    ])
  })

  it('si entra una reserva entre que se contó y se guardó, se descuenta', async () => {
    await reservar(GASEOSA, 2)
    await cargar('count', [{ id: GASEOSA, quantity: 8, seen: 5 }])
    expect((await stocks())[0]).toBe(6)
    await cargar('count', [{ id: GASEOSA, quantity: 1, seen: 9 }], INEXISTENTE)
    expect((await stocks())[0]).toBe(0)
  })

  it('quita la marca de agotado solo si llegó o se contó algo', async () => {
    await db.exec('update products set is_out_of_stock = true')
    await cargar('counter_sale', [{ id: GASEOSA, quantity: 1 }])
    expect(await marcada(GASEOSA)).toBe(true)
    await cargar('count', [{ id: YERBA, quantity: 0 }], PAPAS)
    expect(await marcada(YERBA)).toBe(true)
    // La cantidad no cambia, pero hay
    await cargar('count', [{ id: PAPAS, quantity: 10, seen: 10 }], YERBA)
    expect(await marcada(PAPAS)).toBe(false)
  })

  it('rechaza lo que no es válido', async () => {
    const no = (motivo: string, items: Item[]) => expect(cargar(motivo, items)).rejects
    await no('order', [{ id: GASEOSA, quantity: 1 }]).toThrow('La carga no es válida')
    await no('restock', []).toThrow(/al menos una cantidad/)
    for (const quantity of [0, -1, 1.5, null, 100000]) {
      await no('restock', [{ id: GASEOSA, quantity }]).toThrow(/cantidad no es válida/)
    }
    await no('restock', [{ id: GASEOSA, quantity: 99999 }]).toThrow(/más de 99.999/)
    await no('restock', [{ id: INEXISTENTE, quantity: 1 }]).toThrow(/ya no existe/)
    await no('restock', [
      { id: GASEOSA, quantity: 1 },
      { id: GASEOSA, quantity: 1 },
    ]).toThrow(/repetido/)
    await db.exec(`update products set deleted_at = now() where id = '${GASEOSA}'`)
    await no('restock', [{ id: GASEOSA, quantity: 1 }]).toThrow(/ya no existe/)
  })
})

describe('deshacer una carga', () => {
  it('vuelve todo como estaba, también la marca y lo que no se contaba', async () => {
    await db.exec(`update products set is_out_of_stock = true where id = '${YERBA}'`)
    await cargar('count', [
      { id: GASEOSA, quantity: 50, seen: 5 },
      { id: YERBA, quantity: 7 },
    ])
    expect(await marcada(YERBA)).toBe(false)
    await deshacer()
    expect(await stocks()).toEqual([5, 10, null])
    expect(await marcada(YERBA)).toBe(true)
    expect((await movimientos()).slice(2)).toEqual([
      [-45, 5, 'undo'],
      [-7, null, 'undo'],
    ])
  })

  it('un doble toque no la deshace dos veces, y reintentar la carga no la repite', async () => {
    await cargar('restock', [{ id: GASEOSA, quantity: 12 }])
    await deshacer()
    await deshacer()
    await cargar('restock', [{ id: GASEOSA, quantity: 12 }])
    expect(await stocks()).toEqual([5, 10, null])
  })

  it('respeta lo que se reservó después', async () => {
    await cargar('restock', [{ id: GASEOSA, quantity: 12 }])
    await reservar(GASEOSA, 3)
    await deshacer()
    expect((await stocks())[0]).toBe(2)
  })

  it('si ya no alcanza o se dejó de contar, no toca nada', async () => {
    await cargar('restock', [
      { id: GASEOSA, quantity: 1 },
      { id: PAPAS, quantity: 1 },
    ])
    await reservar(GASEOSA, 6)
    await expect(deshacer()).rejects.toThrow(/"Gaseosa" cambió después/)
    expect(await stocks()).toEqual([0, 11, null])
    await ejecutar('admin', `select set_stock('${GASEOSA}', null)`)
    await expect(deshacer()).rejects.toThrow(/"Gaseosa" cambió después/)
  })

  it('un producto borrado definitivamente no impide deshacer el resto', async () => {
    await db.exec(`insert into products (id, name, category_id, stock)
      values ('${INEXISTENTE}', 'Otro', '${CATEGORIA}', 1)`)
    await cargar('restock', [
      { id: GASEOSA, quantity: 1 },
      { id: INEXISTENTE, quantity: 1 },
    ])
    await db.exec(`delete from products where id = '${INEXISTENTE}'`)
    await deshacer()
    expect(await stocks()).toEqual([5, 10, null])
  })

  it('una venta deshecha no cuenta como venta en "Sin ventas"', async () => {
    const sinVentas = async () => {
      const { rows } = await como(db, 'admin', (tx) =>
        tx.query<{ n: number }>(`select (unsold_products(30) ->> 'total')::int as n`)
      )
      return rows[0].n
    }
    expect(await sinVentas()).toBe(3)
    await cargar('counter_sale', [{ id: GASEOSA, quantity: 1 }])
    expect(await sinVentas()).toBe(2)
    await deshacer()
    expect(await sinVentas()).toBe(3)
  })

  it('rechaza una carga que no existe', async () => {
    await expect(deshacer()).rejects.toThrow(/no se guardó/)
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'service_role'] as const)(
    '%s no carga ni deshace',
    async (rol) => {
      const mensaje = /permission denied|administrador/
      await expect(cargar('restock', [{ id: GASEOSA, quantity: 1 }], CARGA, rol)).rejects.toThrow(
        mensaje
      )
      await expect(deshacer(CARGA, rol)).rejects.toThrow(mensaje)
      expect(await stocks()).toEqual([5, 10, null])
    }
  )

  it.each(['anon', 'authenticated', 'admin'] as const)('%s no lee stock_loads', async (rol) => {
    await expect(ejecutar(rol, 'select * from stock_loads')).rejects.toThrow(/permission denied/)
  })
})
