import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { brandKey } from '../admin/src/lib/brands'
import { productKey } from '../admin/src/lib/catalogSheet'
import { brandKey as brandKeyV2 } from '../admin-v2/src/lib/brands'
import { productKey as productKeyV2 } from '../admin-v2/src/lib/catalogSheet'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const OTRA = '00000000-0000-0000-0000-0000000000c2'
const LATA = '00000000-0000-0000-0000-0000000000d1'
const MEDIO = '00000000-0000-0000-0000-0000000000d2'
const LAYS = '00000000-0000-0000-0000-0000000000d3'
const ELIMINADO = '00000000-0000-0000-0000-0000000000d4'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios'), ('${OTRA}', 'Otra')
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from price_changes;
    delete from products;
    insert into products (id, name, description, price, category_id, brand, stock) values
      ('${LATA}', 'Pepsi', 'Lata', 2500, '${CATEGORIA}', 'Pepsi Co', null),
      ('${MEDIO}', 'Pepsi', '500ml', 2999.97, '${CATEGORIA}', 'Pepsi Co', 5),
      ('${LAYS}', 'Lays', null, null, '${CATEGORIA}', null, null),
      ('${ELIMINADO}', 'Tita', null, 100, '${CATEGORIA}', null, null);
    update products set deleted_at = now() where id = '${ELIMINADO}';
  `)
)
afterAll(() => db?.close())

async function aplicar(cambios: unknown, nuevos: unknown = [], rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: unknown }>('select apply_catalog_sheet($1::jsonb, $2::jsonb) as r', [
      JSON.stringify(cambios),
      JSON.stringify(nuevos),
    ])
  )
  return rows[0].r
}

async function filas(sql: string) {
  return (await db.query<Record<string, unknown>>(sql)).rows
}

const todo = () =>
  Promise.all(
    ['products', 'stock_movements', 'price_changes'].map((tabla) =>
      filas(`select * from ${tabla} order by id`)
    )
  )

const NUEVO = { name: 'Doritos', category_id: CATEGORIA, price: 3500 }

describe('apply_catalog_sheet', () => {
  it('aplica todo junto, con el stock y los precios en su historial', async () => {
    const resultado = await aplicar(
      [
        {
          id: MEDIO,
          before: { name: 'Pepsi', price: 2999.97, stock: 5, category_id: CATEGORIA },
          after: { name: 'Pepsi Black', price: 3100.5, stock: 0, category_id: OTRA },
        },
        {
          id: LAYS,
          before: { description: null, price: null, stock: null },
          after: { description: 'Clásicas', price: 10, stock: 7 },
        },
      ],
      []
    )
    expect(resultado).toEqual({ updated: 2, created: 0 })

    expect(
      await filas(`
        select name, description, price, stock, category_id, brand, is_active,
          out_of_stock_since is not null as agotado
        from products where id in ('${MEDIO}', '${LAYS}') order by id
      `)
    ).toEqual([
      {
        name: 'Pepsi Black',
        description: '500ml',
        price: '3100.50',
        stock: 0,
        category_id: OTRA,
        brand: 'Pepsi Co',
        is_active: true,
        agotado: true,
      },
      {
        name: 'Lays',
        description: 'Clásicas',
        price: '10.00',
        stock: 7,
        category_id: CATEGORIA,
        brand: null,
        is_active: true,
        agotado: false,
      },
    ])
    expect(await filas('select delta, stock, reason from stock_movements order by delta')).toEqual([
      { delta: -5, stock: 0, reason: 'adjustment' },
      { delta: 7, stock: 7, reason: 'adjustment' },
    ])
    // El que no tenía precio no va al historial
    expect(
      await filas('select scope, percentage, rounding, product_count from price_changes')
    ).toEqual([{ scope: 'Planilla de Excel', percentage: null, rounding: null, product_count: 1 }])

    await como(db, 'admin', (tx) =>
      tx.query('select undo_price_change((select id from price_changes), 1)')
    )
    expect(await filas(`select price from products where id = '${MEDIO}'`)).toEqual([
      { price: '2999.97' },
    ])
  })

  it('sin cambios de precio no deja nada en el historial', async () => {
    await aplicar([{ id: LAYS, before: { brand: null }, after: { brand: 'pepsi co' } }])
    expect(await filas(`select brand from products where id = '${LAYS}'`)).toEqual([
      { brand: 'Pepsi Co' },
    ])
    expect(await filas('select 1 from price_changes')).toEqual([])
  })

  it('corrige cómo está escrita una marca si van todos sus productos', async () => {
    await aplicar(
      [LATA, MEDIO].map((id) => ({
        id,
        before: { brand: 'Pepsi Co' },
        after: { brand: 'PepsiCo' },
      }))
    )
    expect(await filas('select distinct brand from products where brand is not null')).toEqual([
      { brand: 'PepsiCo' },
    ])
  })

  it('los nuevos entran pausados, también con el nombre de uno eliminado', async () => {
    const nuevos = [
      { ...NUEVO, brand: 'PEPSI-CO', stock: 0 },
      { ...NUEVO, name: 'Pepsi', description: '2L', stock: 3 },
      { ...NUEVO, name: 'Tita' },
    ]
    expect(await aplicar([], nuevos)).toEqual({ updated: 0, created: 3 })
    expect(
      await filas(`
        select name, description, brand, price, stock, is_active, is_featured,
          out_of_stock_since is not null as agotado
        from products
        where deleted_at is null and id not in ('${LATA}', '${MEDIO}', '${LAYS}') order by name
      `)
    ).toMatchObject([
      { name: 'Doritos', brand: 'Pepsi Co', stock: 0, is_active: false, agotado: true },
      { name: 'Pepsi', description: '2L', stock: 3, is_active: false, agotado: false },
      { name: 'Tita', price: '3500.00', stock: null, is_active: false, is_featured: false },
    ])
    expect(await filas('select delta from stock_movements order by delta')).toEqual([
      { delta: 0 },
      { delta: 3 },
    ])
  })

  const uno = (before: unknown, after: unknown, id = LATA) => [{ id, before, after }]

  it.each<[string, unknown, unknown]>([
    ['Pepsi" cambió mientras', uno({ price: 1 }, { price: 2 }), []],
    ['Pepsi" cambió mientras', uno({}, { price: 2 }), []],
    ['ya no existe', uno({ price: 100 }, { price: 2 }, ELIMINADO), []],
    [
      'está repetido',
      [...uno({ price: 2500 }, { price: 2 }), ...uno({ price: 2500 }, { price: 3 })],
      [],
    ],
    ['no se puede cambiar', uno({ is_active: null }, { is_active: false }), []],
    ['un dato vacío', uno({ price: 2500 }, { price: null }), []],
    ['un dato vacío', uno({ name: 'Pepsi' }, { name: ' ' }), []],
    ['precio que no es válido', uno({ price: 2500 }, { price: 0 }), []],
    ['precio que no es válido', uno({ price: 2500 }, { price: 1.234 }), []],
    ['stock que no es válido', uno({ stock: 5 }, { stock: 1.5 }, MEDIO), []],
    ['stock que no es válido', uno({ stock: 5 }, { stock: -1 }, MEDIO), []],
    ['categoría que ya no existe', uno({ category_id: CATEGORIA }, { category_id: LATA }), []],
    ['más de 40', [], [{ ...NUEVO, brand: 'x'.repeat(41) }]],
    ['necesita nombre, categoría y precio', [], [{ name: 'Doritos', price: 1 }]],
    // El cambio es correcto, pero tampoco queda
    ['dos veces', uno({ price: 2500 }, { price: 9 }), [NUEVO, { ...NUEVO, name: ' doritos ' }]],
    [
      'Ya hay un producto',
      uno({ price: 2500 }, { price: 9 }),
      [{ ...NUEVO, name: 'PÉPSI', description: ' lata' }],
    ],
    ['nada para aplicar', [], []],
    ['no es válida', {}, []],
    ['demasiado', [], Array(1001).fill(NUEVO)],
  ])('rechaza sin cambiar nada: %s', async (mensaje, cambios, nuevos) => {
    const antes = await todo()
    await expect(aplicar(cambios, nuevos)).rejects.toThrow(mensaje)
    expect(await todo()).toEqual(antes)
  })

  it.each<Rol>(['anon', 'authenticated', 'service_role'])('%s no puede usarla', async (rol) => {
    await expect(aplicar([], [NUEVO], rol)).rejects.toThrow(
      rol === 'authenticated' ? 'Solo un administrador' : 'permission denied'
    )
  })

  // La API corta a los 8 segundos. Sin los ajustes de planes de la función, esto pasa el minuto
  it('con el máximo por vez no se pasa de tiempo', async () => {
    await db.exec(`
      delete from products;
      insert into products (id, name, price, category_id, brand)
      select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Producto ' || n, 100,
        '${CATEGORIA}', 'Marca ' || n % 200
      from generate_series(1, 3000) n
    `)
    const cambios = Array.from({ length: 3000 }, (_, i) => ({
      id: `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`,
      before: { price: 100, stock: null, brand: `Marca ${(i + 1) % 200}` },
      after: { price: 120, stock: 9, brand: `Otra ${i % 200}` },
    }))
    const nuevos = Array.from({ length: 1000 }, (_, i) => ({
      ...NUEVO,
      name: `Nuevo ${i}`,
      brand: `Otra ${i % 200}`,
      stock: 3,
    }))
    const inicio = Date.now()
    await aplicar(cambios, nuevos)
    expect(Date.now() - inicio).toBeLessThan(30_000)
  }, 60_000)
})

it('el historial no acepta un porcentaje sin redondeo', async () => {
  await expect(
    db.exec(`insert into price_changes (scope, percentage) values ('x', 10)`)
  ).rejects.toThrow('price_changes_sheet_check')
})

it('las claves de producto y de marca son iguales en los dos admin y en la base', async () => {
  const textos = ['Coca-Cola  1.5L', ' coca cola 15l', 'Ñandú\tÑ', 'ÁÉÍÓÚ üç', '¡!', '100% ñoño']
  for (const texto of textos) {
    const { rows } = await db.query<{ producto: string; sola: string; marca: string }>(
      `select product_key($1, $2) as producto, product_key($1, null) as sola,
        brand_key($1) as marca`,
      [texto, ` ${texto} x`]
    )
    for (const [producto, marca] of [
      [productKey, brandKey],
      [productKeyV2, brandKeyV2],
    ] as const) {
      expect(rows[0]).toEqual({
        producto: producto(texto, ` ${texto} x`),
        sola: producto(texto, null),
        marca: marca(texto),
      })
    }
  }
})
