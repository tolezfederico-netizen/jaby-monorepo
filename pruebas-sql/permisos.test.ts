import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { aplicarMigracion, cargarUsuarios, como, crearBase, filasQueVe, type Rol } from './base'

const PRIVADAS = ['orders', 'order_items', 'customers']
// Ni el administrador la lee: se consulta con is_admin().
const CERRADAS = ['admins']
// Se prueban en aviso-reserva.test.ts.
const AVISOS = ['notification_config', 'notification_devices', 'order_notifications']
// Se prueba en pagos.test.ts.
const PAGOS = ['payment_events']
// Se prueba en arrepentimiento.test.ts.
const ARREPENTIMIENTOS = ['withdrawal_requests']
// Se prueban en stock.test.ts y cargas-stock.test.ts.
const STOCK = ['stock_movements', 'stock_loads']
// Se prueba en precios.test.ts.
const PRECIOS = ['price_changes', 'price_change_items']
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

const SIN_PERMISO = ['anon', 'authenticated'] as const

// Un alta por tabla que se maneja desde el admin (banners y store_config tienen una sola fila).
const ALTAS = {
  categories: `insert into categories (name) values ('Otra')`,
  products: `insert into products (name, price, category_id) values ('Otro', 1, '00000000-0000-0000-0000-0000000000c1')`,
  media_content: `insert into media_content (provider, url, "order") values ('tiktok', 'https://example.com/2', 2)`,
}

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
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
    expect(rows.map((fila) => fila.tabla).sort()).toEqual(
      [
        ...PRIVADAS,
        ...PUBLICAS,
        ...CERRADAS,
        ...AVISOS,
        ...PAGOS,
        ...ARREPENTIMIENTOS,
        ...STOCK,
        ...PRECIOS,
      ].sort()
    )
  })
})

describe('datos privados', () => {
  it.each(PRIVADAS)('anon no lee %s, aunque tenga filas', async (tabla) => {
    expect(await filasQueVe(db, 'service_role', tabla)).toBe(1)
    expect(await filasQueVe(db, 'anon', tabla)).toBe(0)
  })

  it.each(PRIVADAS)('con sesión pero sin ser administrador no se lee %s', async (tabla) => {
    expect(await filasQueVe(db, 'authenticated', tabla)).toBe(0)
  })

  it.each(PRIVADAS)('el administrador lee %s', async (tabla) => {
    expect(await filasQueVe(db, 'admin', tabla)).toBe(1)
  })

  it.each(SIN_PERMISO)('%s no crea reservas ni clientes por su cuenta', async (rol) => {
    await expect(
      ejecutar(
        rol,
        `insert into orders (order_number, modality, customer_name) values (2, 'pickup', 'X')`
      )
    ).rejects.toThrow(/permission denied/)
    await expect(
      ejecutar(rol, `insert into customers (phone, name) values ('5490000000002', 'X')`)
    ).rejects.toThrow(/row-level security/)
  })
})

describe('administradores', () => {
  const esAdmin = async (rol: Rol) => {
    const { rows } = await como(db, rol, (tx) =>
      tx.query<{ si: boolean }>('select is_admin() as si')
    )
    return rows[0].si
  }

  it('is_admin() distingue al administrador de cualquier otro usuario', async () => {
    expect(await esAdmin('admin')).toBe(true)
    expect(await esAdmin('authenticated')).toBe(false)
    await expect(esAdmin('anon')).rejects.toThrow(/permission denied/)
  })

  it.each(['anon', 'authenticated', 'admin'] as const)('%s no lee ni toca admins', async (rol) => {
    for (const sql of [
      'select * from admins',
      `insert into admins (user_id) values ('00000000-0000-0000-0000-000000000001')`,
      'delete from admins',
    ]) {
      await expect(ejecutar(rol, sql)).rejects.toThrow(/permission denied/)
    }
  })
})

describe('datos públicos', () => {
  it.each(PUBLICAS)('%s la leen todos', async (tabla) => {
    for (const rol of ['anon', 'authenticated', 'admin'] as const) {
      expect(await filasQueVe(db, rol, tabla)).toBe(1)
    }
  })
})

describe('escritura', () => {
  // Se deshace, para que cada prueba encuentre los mismos datos.
  const probar = async (rol: Rol, sql: string) => {
    let filas: number | undefined
    await como(db, rol, async (tx) => {
      filas = (await tx.query(sql)).affectedRows
      await tx.rollback()
    })
    return filas
  }

  describe.each(SIN_PERMISO)('%s', (rol) => {
    it.each([...PRIVADAS, ...PUBLICAS])('no modifica ni borra %s', async (tabla) => {
      const modificar = probar(rol, `update ${tabla} set id = id`)
      if (tabla === 'orders') await expect(modificar).rejects.toThrow(/permission denied/)
      else expect(await modificar).toBe(0)
      expect(await probar(rol, `delete from ${tabla}`)).toBe(0)
    })

    it.each(Object.entries(ALTAS))('no crea en %s', async (_tabla, sql) => {
      await expect(probar(rol, sql)).rejects.toThrow(/row-level security/)
    })
  })

  // customers solo se lee: la escriben create_order y anonymize_customer. orders va aparte.
  it.each(['order_items', ...PUBLICAS])('el administrador modifica %s', async (tabla) => {
    expect(await probar('admin', `update ${tabla} set id = id`)).toBe(1)
  })

  it('de una reserva, el administrador cambia el estado y archiva, nada más', async () => {
    expect(await probar('admin', 'update orders set status = status, is_archived = true')).toBe(1)
    for (const sql of [
      'update orders set total = 1',
      `update orders set payment_status = 'approved'`,
      'update orders set public_token = gen_random_uuid()',
      `insert into orders (order_number, modality, customer_name) values (2, 'pickup', 'X')`,
    ]) {
      await expect(probar('admin', sql)).rejects.toThrow(/permission denied/)
    }
  })

  it.each(['order_items', 'banners', 'media_content'])(
    'el administrador borra %s',
    async (tabla) => {
      expect(await probar('admin', `delete from ${tabla}`)).toBe(1)
    }
  )

  it.each(Object.entries(ALTAS))('el administrador crea en %s', async (_tabla, sql) => {
    expect(await probar('admin', sql)).toBe(1)
  })
})

describe('next_order_number', () => {
  it.each(['anon', 'authenticated', 'admin'] as const)('%s no la puede llamar', async (rol) => {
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
      const { rows } = await como(db, 'admin', (tx) =>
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

// schema.sql no incluye el esquema storage: estas migraciones se corren siempre encima.
describe('imágenes', () => {
  const subir = (rol: Rol, bucket = 'Productos') =>
    ejecutar(rol, `insert into storage.objects (bucket_id, name) values ('${bucket}', 'x.webp')`)

  beforeAll(async () => {
    await db.exec(`insert into storage.buckets (id, name) values
      ('Productos', 'Productos'), ('media-thumbnails', 'media-thumbnails'), ('otro', 'otro')
      on conflict do nothing`)
    await aplicarMigracion(db, '20261021010000_storage_productos_policies.sql')
  })

  it('la migración de la 2.1 le saca el permiso a quien no es administrador', async () => {
    expect((await subir('authenticated')).affectedRows).toBe(1)
    await aplicarMigracion(db, '20261223020000_storage_admins.sql')
    await expect(subir('authenticated')).rejects.toThrow(/row-level security/)
    await expect(subir('anon')).rejects.toThrow(/row-level security/)
  })

  it('el administrador sube a los dos buckets de la tienda y a ningún otro', async () => {
    expect((await subir('admin')).affectedRows).toBe(1)
    expect((await subir('admin', 'media-thumbnails')).affectedRows).toBe(1)
    await expect(subir('admin', 'otro')).rejects.toThrow(/row-level security/)
  })

  it('no queda ninguna policy que alcance con tener sesión', async () => {
    const { rows } = await db.query(
      `select tablename, policyname from pg_policies
       where coalesce(qual, '') || coalesce(with_check, '') like '%authenticated%'`
    )
    expect(rows).toEqual([])
  })
})
