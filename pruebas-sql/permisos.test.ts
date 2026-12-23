import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { aplicarMigracion, como, crearBase, filasQueVe, type Rol } from './base'

const PRIVADAS = ['orders', 'order_items', 'customers']
const PUBLICAS = ['banners', 'categories', 'media_content', 'products', 'store_config']

// Una fila por tabla, con datos inventados.
const DATOS = `
insert into categories (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Bebidas');
insert into products (id, name, price, category_id)
  values ('00000000-0000-0000-0000-0000000000a1', 'Producto', 1000, '00000000-0000-0000-0000-0000000000c1');
insert into store_config (store_name, address, whatsapp_number) values ('Local', 'Calle 1', '5490000000000');
insert into banners (text) values ('Promo');
insert into media_content (provider, url, "order") values ('tiktok', 'https://example.com', 1);
insert into customers (phone, name) values ('5490000000001', 'Cliente');
insert into orders (id, order_number, modality, customer_name, total)
  values ('00000000-0000-0000-0000-0000000000b1', 1, 'pickup', 'Cliente', 1000);
insert into order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
  values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Producto', 1, 1000, 1000);
`

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await db.exec(DATOS)
}, 60_000)

afterAll(() => db?.close())

function ejecutar(rol: Rol, sql: string) {
  return como(db, rol, (tx) => tx.query(sql))
}

describe('esquema', () => {
  it('todas las tablas de public tienen RLS y están clasificadas en esta prueba', async () => {
    const { rows } = await db.query<{ tabla: string; rls: boolean }>(
      `select relname as tabla, relrowsecurity as rls from pg_class
       where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')`
    )
    expect(rows.filter((fila) => !fila.rls)).toEqual([])
    expect(rows.map((fila) => fila.tabla).sort()).toEqual([...PRIVADAS, ...PUBLICAS].sort())
  })
})

describe('datos privados', () => {
  it.each(PRIVADAS)('anon no lee %s, aunque tenga filas', async (tabla) => {
    expect(await filasQueVe(db, 'service_role', tabla)).toBe(1)
    expect(await filasQueVe(db, 'anon', tabla)).toBe(0)
  })

  it.each(PRIVADAS)('authenticated lee %s', async (tabla) => {
    expect(await filasQueVe(db, 'authenticated', tabla)).toBe(1)
  })

  it('anon no crea reservas ni clientes por su cuenta', async () => {
    await expect(
      ejecutar(
        'anon',
        `insert into orders (order_number, modality, customer_name) values (2, 'pickup', 'X')`
      )
    ).rejects.toThrow(/row-level security/)
    await expect(
      ejecutar('anon', `insert into customers (phone, name) values ('5490000000002', 'X')`)
    ).rejects.toThrow(/row-level security/)
  })
})

describe('datos públicos', () => {
  it.each(PUBLICAS)('anon lee %s', async (tabla) => {
    expect(await filasQueVe(db, 'anon', tabla)).toBe(1)
  })
})

describe('escritura de anon', () => {
  it.each([...PRIVADAS, ...PUBLICAS])('no modifica ni borra %s', async (tabla) => {
    const cambio = await ejecutar('anon', `update ${tabla} set id = id`)
    const borrado = await ejecutar('anon', `delete from ${tabla}`)
    expect([cambio.affectedRows, borrado.affectedRows]).toEqual([0, 0])
  })
})

describe('next_order_number', () => {
  it.each(['anon', 'authenticated'] as const)('%s no la puede llamar', async (rol) => {
    await expect(ejecutar(rol, 'select next_order_number()')).rejects.toThrow(/permission denied/)
  })

  it('service_role sí', async () => {
    const { rows } = await ejecutar('service_role', 'select next_order_number() as numero')
    expect(rows).toEqual([{ numero: 1 }])
  })
})

describe('out_of_stock_since', () => {
  it('lo completa y lo limpia el trigger', async () => {
    const marcar = async (agotado: boolean) => {
      const { rows } = await como(db, 'authenticated', (tx) =>
        tx.query<{ desde: Date | null }>(
          'update products set is_out_of_stock = $1 returning out_of_stock_since as desde',
          [agotado]
        )
      )
      return rows[0].desde
    }
    expect(await marcar(true)).toBeInstanceOf(Date)
    expect(await marcar(false)).toBeNull()
  })
})

// schema.sql no incluye el esquema storage, así que esta migración se puede correr siempre encima.
describe('migración encima: imágenes de productos', () => {
  const subir = (rol: Rol) =>
    ejecutar(rol, `insert into storage.objects (bucket_id, name) values ('Productos', 'x.webp')`)

  it('después de aplicarla sube authenticated, y anon sigue sin poder', async () => {
    await db.exec(
      `insert into storage.buckets (id, name, public) values ('Productos', 'Productos', true)`
    )
    await expect(subir('authenticated')).rejects.toThrow(/row-level security/)

    await aplicarMigracion(db, '20261021010000_storage_productos_policies.sql')

    expect((await subir('authenticated')).affectedRows).toBe(1)
    await expect(subir('anon')).rejects.toThrow(/row-level security/)
  })
})
