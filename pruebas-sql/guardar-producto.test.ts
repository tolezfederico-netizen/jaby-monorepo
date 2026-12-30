import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const VARIOS = '00000000-0000-0000-0000-0000000000c1'
const BEBIDAS = '00000000-0000-0000-0000-0000000000c2'
const GASEOSA = '00000000-0000-0000-0000-0000000000d1'
const NUEVO = '00000000-0000-4000-8000-0000000000d2'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from products; delete from categories;
    insert into categories (id, name, sort_order) values
      ('${VARIOS}', 'Varios', 0), ('${BEBIDAS}', 'Bebidas', 4);
    insert into products (id, name, description, price, category_id, brand, stock)
      values ('${GASEOSA}', 'Gaseosa', 'Lata', 1000, '${VARIOS}', 'Coca-Cola', 5);
  `)
)

afterAll(() => db?.close())

type Producto = Record<string, unknown>
type Stock = { before: number | null; after: number | null } | null

async function guardar(
  id: string,
  esNuevo: boolean,
  producto: Producto,
  stock: Stock = null,
  rol: Rol = 'admin'
) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<Producto>('select * from save_product($1, $2, $3::jsonb, $4::jsonb)', [
      id,
      esNuevo,
      JSON.stringify(producto),
      stock && JSON.stringify(stock),
    ])
  )
  return rows[0]
}

const ejecutar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))

async function movimientos() {
  const { rows } = await db.query<{ delta: number; stock: number | null; reason: string }>(
    'select delta, stock, reason from stock_movements order by created_at'
  )
  return rows.map((m) => [m.delta, m.stock, m.reason])
}

const ALTA = { name: ' Yerba ', category_id: VARIOS, price: 800, is_active: true }

describe('crear', () => {
  it('guarda el producto y su stock juntos', async () => {
    const creado = await guardar(
      NUEVO,
      true,
      { ...ALTA, description: '', brand: 'COCA  cola', is_featured: true },
      { before: null, after: 12 }
    )
    expect(creado).toMatchObject({
      id: NUEVO,
      name: 'Yerba',
      description: null,
      brand: 'Coca-Cola',
      price: '800.00',
      is_active: true,
      is_featured: true,
      is_out_of_stock: false,
      stock: 12,
      out_of_stock_since: null,
    })
    expect(await movimientos()).toEqual([[12, 12, 'count']])
  })

  it('sin stock no lleva la cuenta, y con 0 queda agotado desde hoy', async () => {
    expect(await guardar(NUEVO, true, ALTA)).toMatchObject({ stock: null })
    expect(await movimientos()).toEqual([])
    await db.exec(`delete from products where id = '${NUEVO}'`)
    const agotado = await guardar(NUEVO, true, ALTA, { before: null, after: 0 })
    expect(agotado).toMatchObject({ stock: 0, out_of_stock_since: expect.any(Date) })
  })

  it('un reintento no crea otro ni repite el movimiento', async () => {
    await guardar(NUEVO, true, ALTA, { before: null, after: 12 })
    await guardar(NUEVO, true, ALTA, { before: null, after: 12 })
    expect((await db.query('select 1 from products')).rows).toHaveLength(2)
    expect(await movimientos()).toEqual([[12, 12, 'count']])
  })

  it('sin precio entra solo pausado', async () => {
    const sinPrecio = { ...ALTA, price: null }
    await expect(guardar(NUEVO, true, sinPrecio)).rejects.toThrow(/Sin precio no se puede publicar/)
    expect(await guardar(NUEVO, true, { ...sinPrecio, is_active: false })).toMatchObject({
      price: null,
      is_active: false,
    })
  })

  it('si el stock no es válido, no crea el producto', async () => {
    await expect(guardar(NUEVO, true, ALTA, { before: null, after: 100000 })).rejects.toThrow(
      /de 0 a 99.999/
    )
    expect((await db.query('select 1 from products')).rows).toHaveLength(1)
  })
})

describe('editar', () => {
  it('cambia solo lo que se manda', async () => {
    expect(
      await guardar(GASEOSA, false, { category_id: BEBIDAS, description: null })
    ).toMatchObject({
      name: 'Gaseosa',
      description: null,
      price: '1000.00',
      category_id: BEBIDAS,
      brand: 'Coca-Cola',
      stock: 5,
    })
    expect(await movimientos()).toEqual([])
  })

  it('cambia el stock y deja de contarlo', async () => {
    await guardar(GASEOSA, false, {}, { before: 5, after: 20 })
    expect(await guardar(GASEOSA, false, {}, { before: 20, after: null })).toMatchObject({
      stock: null,
    })
    expect(await movimientos()).toEqual([
      [15, 20, 'count'],
      [-20, null, 'adjustment'],
    ])
  })

  it('si el stock cambió mientras editaba, no guarda nada', async () => {
    await db.exec(`update products set stock = 3 where id = '${GASEOSA}'`)
    await expect(
      guardar(GASEOSA, false, { name: 'Otra' }, { before: 5, after: 20 })
    ).rejects.toThrow(/cambió mientras editabas: ahora es de 3/)
    expect(await guardar(GASEOSA, false, {})).toMatchObject({ name: 'Gaseosa', stock: 3 })
  })

  it.each([
    [{ name: '  ' }, 'Falta el nombre'],
    [{ category_id: null }, 'Elegí una categoría'],
    [{ category_id: NUEVO }, 'Elegí una categoría'],
    [{ price: 0 }, 'mayor que 0'],
    [{ price: null }, 'Sin precio no se puede publicar'],
    [{ brand: 'x'.repeat(41) }, 'hasta 40 caracteres'],
    [{ stock: 9 }, 'no son válidos'],
    [{ deleted_at: null }, 'no son válidos'],
  ])('rechaza %j', async (cambio, mensaje) => {
    await expect(guardar(GASEOSA, false, cambio)).rejects.toThrow(mensaje)
  })

  it('no revive uno borrado ni cambia uno eliminado', async () => {
    await expect(guardar(NUEVO, false, ALTA)).rejects.toThrow('El producto ya no existe')
    await db.exec(`update products set deleted_at = now() where id = '${GASEOSA}'`)
    await expect(guardar(GASEOSA, false, { name: 'Otra' })).rejects.toThrow(/Eliminados/)
  })
})

describe('ordenar categorías', () => {
  const ordenar = (ids: string[], rol: Rol = 'admin') =>
    como(db, rol, (tx) => tx.query('select sort_categories($1)', [ids]))
  const orden = async () =>
    (await db.query<{ name: string }>('select name from categories order by sort_order')).rows.map(
      (c) => c.name
    )

  it('las deja como se las manda', async () => {
    await ordenar([BEBIDAS, VARIOS])
    expect(await orden()).toEqual(['Bebidas', 'Varios'])
  })

  it('si falta una, sobra o se repite, no cambia nada', async () => {
    for (const ids of [[BEBIDAS], [BEBIDAS, VARIOS, NUEVO], [BEBIDAS, VARIOS, VARIOS], []]) {
      await expect(ordenar(ids)).rejects.toThrow(/cambiaron desde otro lugar/)
    }
    expect(await orden()).toEqual(['Varios', 'Bebidas'])
  })

  it.each(['anon', 'authenticated', 'service_role'] as const)('%s no ordena', async (rol) => {
    await expect(ordenar([BEBIDAS, VARIOS], rol)).rejects.toThrow(/permission denied|administrador/)
  })
})

describe('permisos', () => {
  it.each(['anon', 'authenticated', 'service_role'] as const)(
    '%s no guarda productos',
    async (rol) => {
      await expect(guardar(GASEOSA, false, { name: 'Otra' }, null, rol)).rejects.toThrow(
        /permission denied|administrador/
      )
    }
  )

  it('un cambio directo de otras columnas sigue andando', async () => {
    await ejecutar('admin', `update products set price = null where id = '${GASEOSA}'`)
    await ejecutar('admin', `insert into products (name, category_id) values ('X', '${VARIOS}')`)
    expect((await db.query('select 1 from products')).rows).toHaveLength(2)
  })
})
