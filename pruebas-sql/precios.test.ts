import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getAdjustedPrice, ROUNDINGS } from '../admin/src/lib/prices'
import { getAdjustedPrice as getAdjustedPriceV2 } from '../admin-v2/src/lib/prices'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const A = '00000000-0000-0000-0000-0000000000d1'
const B = '00000000-0000-0000-0000-0000000000d2'
const C = '00000000-0000-0000-0000-0000000000d3'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`insert into categories (id, name) values ('${CATEGORIA}', 'Varios')`)
}, 60_000)

// C no tiene precio
beforeEach(() =>
  db.exec(`
    delete from price_changes;
    delete from products;
    insert into products (id, name, price, category_id) values
      ('${A}', 'A', 1000, '${CATEGORIA}'),
      ('${B}', 'B', 2550.50, '${CATEGORIA}'),
      ('${C}', 'C', null, '${CATEGORIA}');
  `)
)
afterAll(() => db?.close())

const LOS_DOS = [
  { id: A, price: 1000 },
  { id: B, price: 2550.5 },
]

async function cambiar(
  items: unknown,
  porcentaje: number | null = 10,
  redondeo = 10,
  rol: Rol = 'admin'
) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>(`select change_prices($1::jsonb, $2, $3, 'Coca-Cola') as n`, [
      JSON.stringify(items),
      porcentaje,
      redondeo,
    ])
  )
  return rows[0].n
}

async function deshacer(id: string, esperados: number | null, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>('select undo_price_change($1, $2) as n', [id, esperados])
  )
  return rows[0].n
}

async function precios() {
  const { rows } = await db.query<{ price: string | null }>(
    'select price from products order by name'
  )
  return rows.map((r) => (r.price === null ? null : Number(r.price)))
}

async function historial() {
  const { rows } = await db.query<{
    id: string
    product_count: number
    undone_at: Date | null
    restored_count: number | null
  }>('select id, product_count, undone_at, restored_count from price_changes order by created_at')
  return rows
}

it('la base y la vista previa dan lo mismo', async () => {
  const casos: { orden: number; precio: number; porcentaje: number; redondeo: number }[] = []
  for (const precio of [0.01, 1, 49.99, 520, 580, 999.95, 1250.5, 7000, 12345.67, 99999999.99])
    for (const porcentaje of [0.01, 2, 7.25, 10, 12.5, 15, 33.33, 500, -0.5, -5.55, -10, -90])
      for (const redondeo of ROUNDINGS)
        casos.push({ orden: casos.length, precio, porcentaje, redondeo })

  const { rows } = await db.query<{ n: string }>(
    `select adjusted_price(c.precio, c.porcentaje, c.redondeo) as n
     from jsonb_to_recordset($1::jsonb)
       as c (orden integer, precio numeric, porcentaje numeric, redondeo integer)
     order by c.orden`,
    [JSON.stringify(casos)]
  )
  for (const calcular of [getAdjustedPrice, getAdjustedPriceV2]) {
    expect(rows.map((r) => Number(r.n))).toEqual(
      casos.map((c) => calcular(c.precio, c.porcentaje, c.redondeo))
    )
  }
})

describe('change_prices', () => {
  it('cambia solo los elegidos y guarda el precio de antes', async () => {
    expect(await cambiar(LOS_DOS)).toBe(2)
    expect(await precios()).toEqual([1100, 2810, null])

    expect(await cambiar([{ id: A, price: 1100 }], -10)).toBe(1)
    expect(await precios()).toEqual([990, 2810, null])

    const { rows } = await db.query(
      'select old_price, new_price from price_change_items order by 1'
    )
    expect(rows).toEqual([
      { old_price: '1000.00', new_price: '1100.00' },
      { old_price: '1100.00', new_price: '990.00' },
      { old_price: '2550.50', new_price: '2810.00' },
    ])
    expect((await historial()).map((c) => c.product_count)).toEqual([2, 1])
  })

  it('no cuenta ni guarda los que el redondeo deja igual', async () => {
    expect(await cambiar(LOS_DOS, 2, 100)).toBe(1) // 1.020 → 1.000; 2.601,51 → 2.600
    expect(await precios()).toEqual([1000, 2600, null])
  })

  it.each<[string, unknown, number | null, number, string]>([
    ['sin productos', [], 10, 10, 'al menos un producto'],
    ['productos null', null, 10, 10, 'al menos un producto'],
    [
      'un producto que no existe',
      [{ id: CATEGORIA, price: 1 }],
      10,
      10,
      'cambió desde que abriste',
    ],
    ['un producto sin precio', [{ id: C, price: null }], 10, 10, 'cambió desde que abriste'],
    ['un precio viejo', [LOS_DOS[0], { id: B, price: 2000 }], 10, 10, 'cambió desde que abriste'],
    ['porcentaje 0', LOS_DOS, 0, 10, 'porcentaje no es válido'],
    ['porcentaje null', LOS_DOS, null, 10, 'porcentaje no es válido'],
    ['bajar de más', LOS_DOS, -90.01, 10, 'porcentaje no es válido'],
    ['subir de más', LOS_DOS, 500.01, 10, 'porcentaje no es válido'],
    ['tres decimales', LOS_DOS, 1.234, 10, 'porcentaje no es válido'],
    ['otro redondeo', LOS_DOS, 10, 7, 'redondeo no es válido'],
    ['nada que cambiar', [LOS_DOS[0]], 1, 100, 'no cambia ningún precio'],
  ])('rechaza %s y no toca nada', async (_caso, items, porcentaje, redondeo, mensaje) => {
    await expect(cambiar(items, porcentaje, redondeo)).rejects.toThrow(mensaje)
    expect(await precios()).toEqual([1000, 2550.5, null])
    expect(await historial()).toEqual([])
  })

  it('no deja un precio en 0', async () => {
    await db.exec(`update products set price = 40 where id = '${A}'`)
    await expect(cambiar([{ id: A, price: 40 }, LOS_DOS[1]], -10, 100)).rejects.toThrow(
      'quedaría en $0'
    )
    expect(await precios()).toEqual([40, 2550.5, null])
  })
})

describe('undo_price_change', () => {
  it('devuelve los precios una sola vez', async () => {
    await cambiar(LOS_DOS)
    const [{ id }] = await historial()
    expect(await deshacer(id, 2)).toBe(2)
    expect(await precios()).toEqual([1000, 2550.5, null])
    expect(await historial()).toEqual([
      { id, product_count: 2, undone_at: expect.any(Date), restored_count: 2 },
    ])
    await expect(deshacer(id, 2)).rejects.toThrow('ya se deshizo')
  })

  it('no pisa lo que se editó después', async () => {
    await cambiar(LOS_DOS)
    await db.exec(`update products set price = 1500 where id = '${A}'`)
    const [{ id }] = await historial()
    await expect(deshacer(id, 2)).rejects.toThrow('cambió desde que abriste')
    await expect(deshacer(id, null)).rejects.toThrow('cambió desde que abriste')
    expect(await precios()).toEqual([1500, 2810, null])
    expect(await deshacer(id, 1)).toBe(1)
    expect(await precios()).toEqual([1500, 2550.5, null])
  })

  it('con dos cambios seguidos, hay que empezar por el último', async () => {
    await cambiar([LOS_DOS[0]])
    await cambiar([{ id: A, price: 1100 }])
    const [primero, segundo] = await historial()
    await expect(deshacer(primero.id, 1)).rejects.toThrow('no hay nada para deshacer')
    await deshacer(segundo.id, 1)
    await deshacer(primero.id, 1)
    expect((await precios())[0]).toBe(1000)
  })

  it('sigue andando si se eliminó un producto', async () => {
    await cambiar(LOS_DOS)
    await db.exec(`delete from products where id = '${A}'`)
    const [{ id }] = await historial()
    expect(await deshacer(id, 1)).toBe(1)
    expect(await precios()).toEqual([2550.5, null])
    await expect(deshacer(CATEGORIA, 1)).rejects.toThrow('ya no existe')
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'service_role'] as const)(
    '%s no cambia ni deshace',
    async (rol) => {
      await cambiar([LOS_DOS[0]])
      const [{ id }] = await historial()
      const rechazo = /permission denied|administrador/
      await expect(cambiar([LOS_DOS[1]], 10, 10, rol)).rejects.toThrow(rechazo)
      await expect(deshacer(id, 1, rol)).rejects.toThrow(rechazo)
      expect(await precios()).toEqual([1100, 2550.5, null])
    }
  )

  it.each(['price_changes', 'price_change_items'])(
    '%s la lee solo el administrador, y nadie la escribe',
    async (tabla) => {
      await cambiar([LOS_DOS[0]])
      const ejecutar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))
      const leer = async (rol: Rol) => (await ejecutar(rol, `select * from ${tabla}`)).rows.length
      expect(await leer('admin')).toBe(1)
      expect(await leer('authenticated')).toBe(0)
      await expect(leer('anon')).rejects.toThrow(/permission denied/)
      await expect(ejecutar('admin', `delete from ${tabla}`)).rejects.toThrow(/permission denied/)
      await expect(ejecutar('admin', `insert into ${tabla} default values`)).rejects.toThrow(
        /permission denied/
      )
    }
  )
})
