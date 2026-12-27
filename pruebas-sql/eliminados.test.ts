import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, SIEMPRE_ABIERTO, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const A = '00000000-0000-0000-0000-0000000000d1'
const B = '00000000-0000-0000-0000-0000000000d2'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id) values
      ('${A}', 'A', 1000, '${CATEGORIA}'), ('${B}', 'B', 500, '${CATEGORIA}');
    insert into store_config (store_name, address, whatsapp_number, business_schedule)
      values ('Local', 'Calle 1', '5491100000000', '${SIEMPRE_ABIERTO}');
  `)
}, 60_000)

beforeEach(() =>
  db.exec(
    'update products set deleted_at = null, is_active = true, is_featured = true, brand = null'
  )
)

afterAll(() => db?.close())

const ejecutar = (sql: string, rol: Rol = 'admin') => como(db, rol, (tx) => tx.query(sql))
const eliminar = (id: string) =>
  ejecutar(`update products set deleted_at = '2000-01-01' where id = '${id}'`)

async function producto(id: string) {
  const { rows } = await db.query<{
    is_active: boolean
    is_featured: boolean
    brand: string | null
    deleted_at: Date | null
  }>('select is_active, is_featured, brand, deleted_at from products where id = $1', [id])
  return rows[0]
}

describe('un producto eliminado', () => {
  it('queda pausado, sin destacar y con la fecha de la base', async () => {
    await eliminar(A)
    const p = await producto(A)
    expect(p).toMatchObject({ is_active: false, is_featured: false })
    expect(p.deleted_at!.getFullYear()).toBeGreaterThan(2000)
  })

  it('no se puede activar ni cambiarle la fecha', async () => {
    await eliminar(A)
    const antes = (await producto(A)).deleted_at
    await ejecutar(`update products set is_active = true, deleted_at = now() + interval '1 day'`)
    expect(await producto(A)).toMatchObject({ is_active: false, deleted_at: antes })
  })

  it('no se puede reservar', async () => {
    await eliminar(A)
    const pedido = {
      modality: 'pickup',
      customer_name: 'Cliente',
      customer_phone: '5491123456789',
      is_adult: true,
      items: [{ product_id: A, product_name: 'A', quantity: 1 }],
    }
    await expect(
      como(db, 'service_role', (tx) =>
        tx.query('select public.create_order($1::jsonb)', [JSON.stringify(pedido)])
      )
    ).rejects.toThrow('ya no está disponible')
  })

  it('al recuperarlo sigue pausado', async () => {
    await eliminar(A)
    await ejecutar(`update products set deleted_at = null where id = '${A}'`)
    expect(await producto(A)).toMatchObject({ is_active: false, deleted_at: null })
  })

  it('no decide cómo se escribe una marca, y al recuperarlo toma la actual', async () => {
    await ejecutar(`update products set brand = 'coca cola' where id = '${A}'`)
    await eliminar(A)
    await ejecutar(`update products set brand = 'Coca-Cola' where id = '${B}'`)
    expect((await producto(B)).brand).toBe('Coca-Cola')

    await ejecutar(`update products set deleted_at = null, brand = 'coca cola' where id = '${A}'`)
    expect((await producto(A)).brand).toBe('Coca-Cola')
  })

  it('sin ser administrador no se elimina', async () => {
    await ejecutar(`update products set deleted_at = now()`, 'authenticated')
    expect((await producto(A)).deleted_at).toBeNull()
  })
})
