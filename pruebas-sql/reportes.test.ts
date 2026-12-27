import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const [GASEOSA, PAPAS, VIEJO, NUEVO, APARTADO, MOSTRADOR] = [1, 2, 3, 4, 5, 6].map(id)

let db: PGlite

interface Pedido {
  n: number
  estado?: string
  modalidad?: string
  envio?: number
  completado?: string | null
  pago?: string
  archivada?: boolean
  items: [producto: string | null, nombre: string, cantidad: number, precio: number][]
}

async function cargar({
  n,
  estado = 'completed',
  modalidad = 'pickup',
  envio = 0,
  completado = '2027-03-10T15:00:00Z',
  pago = 'not_applicable',
  archivada = false,
  items,
}: Pedido) {
  const total = envio + items.reduce((sum, [, , cantidad, precio]) => sum + cantidad * precio, 0)
  const metodo = pago === 'not_applicable' ? 'on_site' : 'mercadopago'
  await db.query(
    `insert into orders (id, order_number, status, modality, customer_name, total, delivery_cost,
       completed_at, payment_method, payment_status, payment_expires_at, is_archived)
     values ($1, $2, $3, $4, 'X', $5, $6, $7, $8, $9, $10, $11)`,
    [
      id(100 + n),
      n,
      estado,
      modalidad,
      total,
      envio || null,
      completado,
      metodo,
      pago,
      metodo === 'on_site' ? null : '2027-03-10T15:00:00Z',
      archivada,
    ]
  )
  for (const [producto, nombre, cantidad, precio] of items) {
    await db.query(
      `insert into order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
       values ($1, $2, $3, $4, $5, $6)`,
      [id(100 + n), producto, nombre, cantidad, precio, cantidad * precio]
    )
  }
}

interface Reporte {
  grouping: string
  summary: Record<string, number>
  modality: Record<string, { orders: number; sold: number }>
  series: { period: string; sold: number; orders: number }[]
  top_units: { name: string; units: number; amount: number }[]
  top_amount: { name: string; units: number; amount: number }[]
}

async function reporte(desde: string, hasta: string, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: Reporte }>('select sales_report($1, $2) as r', [desde, hasta])
  )
  return rows[0].r
}

async function sinVentas(dias: number, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: { total: number; products: { name: string }[] } }>(
      'select unsold_products($1) as r',
      [dias]
    )
  )
  return rows[0].r
}

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, price, category_id, created_at)
    select v.id::uuid, v.name, 100, '${CATEGORIA}', now() - interval '200 days'
    from (values ('${GASEOSA}', 'Gaseosa'), ('${PAPAS}', 'Papas'), ('${VIEJO}', 'Viejo'),
      ('${APARTADO}', 'Apartado'), ('${MOSTRADOR}', 'Mostrador')) as v (id, name);
    insert into products (id, name, price, category_id) values
      ('${NUEVO}', 'Nuevo', 100, '${CATEGORIA}');
    insert into stock_movements (product_id, delta, reason) values ('${MOSTRADOR}', -1, 'counter_sale');
  `)

  await cargar({ n: 1, items: [[GASEOSA, 'Gaseosa', 3, 100]] })
  await cargar({ n: 2, modalidad: 'delivery', envio: 50, items: [[PAPAS, 'Papas', 1, 900]] })
  // 1 de abril a las 02:00 UTC: en Argentina todavía es marzo
  await cargar({ n: 3, completado: '2027-04-01T02:00:00Z', items: [[null, 'Borrado', 1, 40]] })
  await cargar({ n: 4, archivada: true, items: [[GASEOSA, 'Gaseosa', 1, 100]] })
  // No cuentan: devuelta, cancelada y en curso
  await cargar({ n: 5, pago: 'refunded', items: [[GASEOSA, 'Gaseosa', 9, 100]] })
  await cargar({ n: 6, estado: 'cancelled', completado: null, items: [[VIEJO, 'Viejo', 1, 100]] })
  await cargar({
    n: 7,
    estado: 'pending',
    completado: null,
    items: [[APARTADO, 'Apartado', 1, 100]],
  })
}, 60_000)

afterAll(() => db?.close())

describe('sales_report', () => {
  it('suma solo lo completado, sin el envío', async () => {
    const r = await reporte('2027-03-01', '2027-03-31')

    expect(r.summary).toEqual({
      sold: 1340,
      orders: 4,
      average: 335,
      units: 6,
      delivery_fees: 50,
    })
    expect(r.modality).toEqual({
      pickup: { orders: 3, sold: 440 },
      delivery: { orders: 1, sold: 900 },
    })
  })

  it('ordena los más vendidos por unidades y por monto', async () => {
    const r = await reporte('2027-03-01', '2027-03-31')

    expect(r.top_units.map((p) => p.name)).toEqual(['Gaseosa', 'Papas', 'Borrado'])
    expect(r.top_amount.map((p) => p.name)).toEqual(['Papas', 'Gaseosa', 'Borrado'])
  })

  it('arma una barra por día, con los días de Argentina', async () => {
    const r = await reporte('2027-03-01', '2027-03-31')

    expect(r.grouping).toBe('day')
    expect(r.series).toHaveLength(31)
    expect(r.series[9]).toEqual({ period: '2027-03-10', sold: 1300, orders: 3 })
    expect(r.series[30]).toEqual({ period: '2027-03-31', sold: 40, orders: 1 })
  })

  it('con más de dos meses, una por mes', async () => {
    const r = await reporte('2026-05-01', '2027-04-30')

    expect(r.grouping).toBe('month')
    expect(r.series).toHaveLength(12)
    expect(r.series[10]).toEqual({ period: '2027-03-01', sold: 1340, orders: 4 })
  })

  it('un período sin ventas viene en cero', async () => {
    const r = await reporte('2027-01-01', '2027-01-07')

    expect(r.summary).toEqual({ sold: 0, orders: 0, average: 0, units: 0, delivery_fees: 0 })
    expect(r.top_units).toEqual([])
  })

  it('rechaza un período al revés o de más de 2 años', async () => {
    await expect(reporte('2027-03-02', '2027-03-01')).rejects.toThrow('no es válido')
    await expect(reporte('2024-01-01', '2027-03-01')).rejects.toThrow('hasta 2 años')
  })
})

describe('unsold_products', () => {
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString()

  // Fechas relativas a hoy, para que no dependa de cuándo se corre
  beforeAll(async () => {
    await cargar({ n: 8, completado: hace(1), items: [[GASEOSA, 'Gaseosa', 1, 100]] })
    await cargar({ n: 9, completado: hace(1), items: [[PAPAS, 'Papas', 1, 100]] })
    await cargar({ n: 10, completado: hace(45), items: [[VIEJO, 'Viejo', 1, 100]] })
  })

  const nombres = async (dias: number) => (await sinVentas(dias)).products.map((p) => p.name)

  it('deja afuera lo nuevo, lo vendido en mostrador y lo que está reservado', async () => {
    expect(await nombres(30)).toEqual(['Viejo'])
    expect(await nombres(60)).toEqual([])
  })

  it.each(['is_active = false', 'is_out_of_stock = true', 'stock = 0', 'deleted_at = now()'])(
    'deja afuera un producto con %s',
    async (cambio) => {
      await db.exec(`update products set ${cambio} where id = '${VIEJO}'`)
      expect(await nombres(30)).toEqual([])
      await db.exec(`
        update products set deleted_at = null where id = '${VIEJO}';
        update products set is_active = true, is_out_of_stock = false, stock = null
        where id = '${VIEJO}';
      `)
    }
  )

  it('rechaza un plazo fuera de rango', async () => {
    await expect(sinVentas(0)).rejects.toThrow('de 1 a 365')
  })
})

describe('permisos', () => {
  it('solo un administrador ve los reportes', async () => {
    for (const rol of ['anon', 'authenticated', 'service_role'] as const) {
      await expect(reporte('2027-03-01', '2027-03-31', rol)).rejects.toThrow()
      await expect(sinVentas(30, rol)).rejects.toThrow()
    }
  })
})
