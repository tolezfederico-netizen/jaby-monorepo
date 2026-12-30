import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, SIEMPRE_ABIERTO, type Rol } from './base'

const PRODUCTO = '00000000-0000-0000-0000-0000000000d1'
const AHORA = `(now() at time zone 'America/Argentina/Buenos_Aires')`

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name, age_restriction)
      values ('00000000-0000-0000-0000-0000000000c1', 'Varios', 'none');
    insert into products (id, name, price, category_id)
      values ('${PRODUCTO}', 'Papas', 500, '00000000-0000-0000-0000-0000000000c1');
    insert into store_config (store_name, address, whatsapp_number)
      values ('Local', 'Calle 1', '5491100000000');
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from orders; delete from customers;
    update store_config set is_app_active = true, delivery_enabled = true,
      delivery_paused_until = null,
      business_schedule = '${SIEMPRE_ABIERTO}', delivery_schedule = '${SIEMPRE_ABIERTO}';
  `)
)

afterAll(() => db?.close())

const cortar = (rol: Rol, cortado = true) =>
  como(db, rol, (tx) => tx.query('select public.set_delivery_paused($1)', [cortado]))

/** Hasta cuándo quedó cortado, en hora argentina: días desde hoy y hora. */
async function leer() {
  const { rows } = await db.query<{ dias: number | null; hora: string | null }>(
    `select hasta::date - ${AHORA}::date as dias, to_char(hasta, 'HH24:MI') as hora
     from (select delivery_paused_until at time zone 'America/Argentina/Buenos_Aires' as hasta
           from store_config) as c`
  )
  return rows[0]
}

/** Horario de delivery con una franja solo el día pedido, contado desde hoy (-1 = ayer). */
const horario = (dias: number, open: string, close: string) =>
  db.exec(`update store_config set delivery_schedule = (
    select jsonb_agg(
      case when n = extract(isodow from ${AHORA} + interval '${dias} days')
        then jsonb_build_array(jsonb_build_object('open', ${open}, 'close', ${close}))
        else '[]'::jsonb end
      order by n
    ) from generate_series(1, 7) as n
  )`)

const reservar = (modality: 'pickup' | 'delivery', attempt_key?: string) =>
  como(db, 'service_role', (tx) =>
    tx.query<{ r: { order_id: string } }>('select public.create_order($1::jsonb) as r', [
      JSON.stringify({
        modality,
        attempt_key,
        customer_name: 'Cliente',
        customer_phone: '5491123456789',
        customer_address: 'Calle 1',
        items: [{ product_id: PRODUCTO, product_name: 'x', quantity: 1 }],
      }),
    ])
  )

describe('hasta cuándo corta', () => {
  it('hasta la medianoche', async () => {
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 1, hora: '00:00' })
  })

  it('sin delivery hoy, también', async () => {
    await db.exec(`update store_config set delivery_schedule = '[[],[],[],[],[],[],[]]'`)
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 1, hora: '00:00' })
  })

  it('si el turno de hoy pasa la medianoche, hasta que cierra', async () => {
    await horario(0, `'20:00'`, `'02:00'`)
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 1, hora: '02:00' })
  })

  it('con el turno de ayer abierto, solo ese turno', async () => {
    // Cierra hoy a las 23:59: a cualquier hora del día (menos ese minuto) sigue abierto
    await horario(-1, `'23:59'`, `'23:59'`)
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 0, hora: '23:59' })
  })

  it('un turno de ayer que ya cerró no cuenta', async () => {
    await horario(-1, `'20:00'`, `'00:00'`)
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 1, hora: '00:00' })
  })

  it('cortar dos veces da lo mismo, y se puede volver a poner', async () => {
    await cortar('admin')
    await cortar('admin')
    expect(await leer()).toEqual({ dias: 1, hora: '00:00' })
    await cortar('admin', false)
    expect(await leer()).toEqual({ dias: null, hora: null })
  })

  it('no corta un delivery apagado', async () => {
    await db.exec('update store_config set delivery_enabled = false')
    await expect(cortar('admin')).rejects.toThrow('El delivery está apagado en Configuración')
  })
})

describe('create_order', () => {
  it('rechaza el delivery y deja reservar con retiro', async () => {
    await cortar('admin')
    await expect(reservar('delivery')).rejects.toThrow(
      'El delivery está suspendido por hoy. Podés reservar con retiro en el local.'
    )
    await reservar('pickup')
  })

  it('vuelve solo cuando pasa la hora', async () => {
    await db.exec(`update store_config set delivery_paused_until = now() - interval '1 minute'`)
    await reservar('delivery')
  })

  it('un reintento devuelve la reserva hecha antes del corte', async () => {
    const clave = '00000000-0000-0000-0000-0000000000f1'
    const primera = await reservar('delivery', clave)
    await cortar('admin')
    const segunda = await reservar('delivery', clave)
    expect(segunda.rows[0].r.order_id).toBe(primera.rows[0].r.order_id)
  })
})

describe('permisos', () => {
  it('solo un administrador', async () => {
    for (const rol of ['anon', 'authenticated', 'service_role'] as const) {
      await expect(cortar(rol)).rejects.toMatchObject({ code: '42501' })
    }
    expect(await leer()).toEqual({ dias: null, hora: null })
  })
})
